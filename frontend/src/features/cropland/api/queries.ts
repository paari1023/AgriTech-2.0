export const croplandKeys = {
  all: ['cropland'] as const,
  workspace: () => [...croplandKeys.all, 'workspace'] as const,
  plots: (availableOnly = false) => [...croplandKeys.all, 'plots', availableOnly] as const,
  recommendations: (plotId: string, season: string, extent?: number) =>
    [...croplandKeys.all, 'recommendations', plotId, season, extent ?? null] as const,
  observations: (cropId: string) => [...croplandKeys.all, 'observations', cropId] as const,
  harvests: (cropId: string) => [...croplandKeys.all, 'harvests', cropId] as const,
  tasks: (cropId: string) => [...croplandKeys.all, 'tasks', cropId] as const,
  soilReadings: (plotId: string) => [...croplandKeys.all, 'soil-readings', plotId] as const,
  inputs: (cropId: string) => [...croplandKeys.all, 'inputs', cropId] as const,
  timeline: (cropId: string) => [...croplandKeys.all, 'timeline', cropId] as const,
  passport: (harvestId: string) => [...croplandKeys.all, 'passport', harvestId] as const,
};
