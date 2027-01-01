'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  createCropTask,
  createCultivationPlan,
  decideLeaseAgreement,
  getCropTimeline,
  getCroplandWorkspace,
  getHarvestPassport,
  getPlotCropRecommendations,
  listCropHarvests,
  listCropInputs,
  listCropObservations,
  listCropTasks,
  listPlotSoilReadings,
  listPlots,
  recordCropHarvest,
  recordCropInput,
  recordCropObservation,
  recordPlotSoilReading,
  registerCrop,
  registerLandPlot,
  requestLeaseAgreement,
  reviewCultivationPlan,
  setPlotAvailability,
  updateCultivationPlan,
  updateLandPlotDetails,
  updateTaskStatus,
  uploadPlotDocument,
  verifyPlotOwnership,
  verifyPlotSuitability,
  withdrawLeaseAgreement,
} from '../services/cropland-api';
import { croplandKeys } from './queries';

export function useCroplandWorkspace() {
  return useQuery({
    queryKey: croplandKeys.workspace(),
    queryFn: ({ signal }) => getCroplandWorkspace(signal),
  });
}

export function useLandPlots(availableOnly = false) {
  return useQuery({
    queryKey: croplandKeys.plots(availableOnly),
    queryFn: ({ signal }) => listPlots(availableOnly, signal),
  });
}

export function usePlotCropRecommendations(
  plotId: string,
  season: string,
  extent?: number,
  enabled = true,
) {
  return useQuery({
    queryKey: croplandKeys.recommendations(plotId, season, extent),
    queryFn: ({ signal }) => getPlotCropRecommendations(plotId, season, extent, signal),
    enabled: enabled && Boolean(plotId),
  });
}

export function useCropObservations(cropId: string, enabled = true) {
  return useQuery({
    queryKey: croplandKeys.observations(cropId),
    queryFn: ({ signal }) => listCropObservations(cropId, signal),
    enabled: enabled && Boolean(cropId),
  });
}

export function useCropHarvests(cropId: string, enabled = true) {
  return useQuery({
    queryKey: croplandKeys.harvests(cropId),
    queryFn: ({ signal }) => listCropHarvests(cropId, signal),
    enabled: enabled && Boolean(cropId),
  });
}

export function useCropTasks(cropId: string, enabled = true) {
  return useQuery({
    queryKey: croplandKeys.tasks(cropId),
    queryFn: ({ signal }) => listCropTasks(cropId, signal),
    enabled: enabled && Boolean(cropId),
  });
}

export function usePlotSoilReadings(plotId: string, enabled = true) {
  return useQuery({
    queryKey: croplandKeys.soilReadings(plotId),
    queryFn: ({ signal }) => listPlotSoilReadings(plotId, signal),
    enabled: enabled && Boolean(plotId),
  });
}

export function useCropInputs(cropId: string, enabled = true) {
  return useQuery({
    queryKey: croplandKeys.inputs(cropId),
    queryFn: ({ signal }) => listCropInputs(cropId, signal),
    enabled: enabled && Boolean(cropId),
  });
}

export function useCropTimeline(cropId: string, enabled = true) {
  return useQuery({
    queryKey: croplandKeys.timeline(cropId),
    queryFn: ({ signal }) => getCropTimeline(cropId, signal),
    enabled: enabled && Boolean(cropId),
  });
}

export function useHarvestPassport(harvestId: string, enabled = true) {
  return useQuery({
    queryKey: croplandKeys.passport(harvestId),
    queryFn: ({ signal }) => getHarvestPassport(harvestId, signal),
    enabled: enabled && Boolean(harvestId),
  });
}

function useCroplandMutation<TVariables, TResult>(
  mutationFn: (variables: TVariables) => Promise<TResult>,
) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn,
    onSuccess: () => queryClient.invalidateQueries({ queryKey: croplandKeys.all }),
  });
}

export function useRegisterLandPlot() {
  return useCroplandMutation(registerLandPlot);
}

export function useUpdateLandPlotDetails() {
  return useCroplandMutation(
    ({
      plotId,
      payload,
    }: {
      plotId: string;
      payload: Parameters<typeof updateLandPlotDetails>[1];
    }) => updateLandPlotDetails(plotId, payload),
  );
}

export function useVerifyPlotOwnership() {
  return useCroplandMutation(
    ({ plotId, payload }: { plotId: string; payload: Parameters<typeof verifyPlotOwnership>[1] }) =>
      verifyPlotOwnership(plotId, payload),
  );
}

export function useVerifyPlotSuitability() {
  return useCroplandMutation(
    ({
      plotId,
      payload,
    }: {
      plotId: string;
      payload: Parameters<typeof verifyPlotSuitability>[1];
    }) => verifyPlotSuitability(plotId, payload),
  );
}

export function useUploadPlotDocument() {
  return useCroplandMutation(
    ({ plotId, payload }: { plotId: string; payload: Parameters<typeof uploadPlotDocument>[1] }) =>
      uploadPlotDocument(plotId, payload),
  );
}

export function useSetPlotAvailability() {
  return useCroplandMutation(
    ({ plotId, payload }: { plotId: string; payload: Parameters<typeof setPlotAvailability>[1] }) =>
      setPlotAvailability(plotId, payload),
  );
}

export function useRequestLeaseAgreement() {
  return useCroplandMutation(requestLeaseAgreement);
}

export function useDecideLeaseAgreement() {
  return useCroplandMutation(
    ({
      agreementId,
      payload,
    }: {
      agreementId: string;
      payload: Parameters<typeof decideLeaseAgreement>[1];
    }) => decideLeaseAgreement(agreementId, payload),
  );
}

export function useWithdrawLeaseAgreement() {
  return useCroplandMutation(withdrawLeaseAgreement);
}

export function useCreateCultivationPlan() {
  return useCroplandMutation(createCultivationPlan);
}

export function useUpdateCultivationPlan() {
  return useCroplandMutation(
    ({
      planId,
      payload,
    }: {
      planId: string;
      payload: Parameters<typeof updateCultivationPlan>[1];
    }) => updateCultivationPlan(planId, payload),
  );
}

export function useReviewCultivationPlan() {
  return useCroplandMutation(
    ({
      planId,
      payload,
    }: {
      planId: string;
      payload: Parameters<typeof reviewCultivationPlan>[1];
    }) => reviewCultivationPlan(planId, payload),
  );
}

export function useRegisterCrop() {
  return useCroplandMutation(registerCrop);
}

export function useRecordCropObservation() {
  return useCroplandMutation(
    ({
      cropId,
      payload,
    }: {
      cropId: string;
      payload: Parameters<typeof recordCropObservation>[1];
    }) => recordCropObservation(cropId, payload),
  );
}

export function useRecordCropHarvest() {
  return useCroplandMutation(
    ({ cropId, payload }: { cropId: string; payload: Parameters<typeof recordCropHarvest>[1] }) =>
      recordCropHarvest(cropId, payload),
  );
}

export function useCreateCropTask() {
  return useCroplandMutation(
    ({ cropId, payload }: { cropId: string; payload: Parameters<typeof createCropTask>[1] }) =>
      createCropTask(cropId, payload),
  );
}

export function useUpdateTaskStatus() {
  return useCroplandMutation(
    ({ taskId, payload }: { taskId: string; payload: Parameters<typeof updateTaskStatus>[1] }) =>
      updateTaskStatus(taskId, payload),
  );
}

export function useRecordPlotSoilReading() {
  return useCroplandMutation(
    ({
      plotId,
      payload,
    }: {
      plotId: string;
      payload: Parameters<typeof recordPlotSoilReading>[1];
    }) => recordPlotSoilReading(plotId, payload),
  );
}

export function useRecordCropInput() {
  return useCroplandMutation(
    ({ cropId, payload }: { cropId: string; payload: Parameters<typeof recordCropInput>[1] }) =>
      recordCropInput(cropId, payload),
  );
}
