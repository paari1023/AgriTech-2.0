import type {
  Crop,
  CroplandWorkspaceSnapshot,
  CultivationPlan,
  ExtentUnit,
  LandPlot,
} from '@/types/cropland';
import { EXTENT_UNIT_LABELS } from '../constants';

export function formatShortDate(iso?: string): string {
  if (!iso) return 'TBD';
  const parsed = Date.parse(iso.length === 10 ? `${iso}T00:00:00Z` : iso);
  if (Number.isNaN(parsed)) return iso;
  return new Date(parsed).toLocaleDateString('en-GB', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
}

export function firstNameOf(fullName: string): string {
  return fullName.trim().split(/\s+/)[0] || fullName;
}

export function formatExtentUnit(unit?: string): string {
  if (!unit) return EXTENT_UNIT_LABELS.acres;
  const normalized = unit.toLowerCase() as ExtentUnit;
  return EXTENT_UNIT_LABELS[normalized] ?? unit;
}

export function formatExtentWithUnit(extent: number, unit?: string): string {
  return `${extent} ${formatExtentUnit(unit)}`;
}

export function resolveCropExtentUnit(
  crop: Crop,
  plots: LandPlot[],
  plans: CultivationPlan[],
): ExtentUnit {
  if (crop.extentUnit) return crop.extentUnit;
  const plan = plans.find((p) => p.id === crop.planId);
  if (plan?.extentUnit) return plan.extentUnit;
  const landId = crop.landId || plan?.landId;
  if (landId) {
    const plot = plots.find((p) => p.id === landId);
    if (plot?.extentUnit) return plot.extentUnit;
  }
  return 'acres';
}

export function resolveUserRegionLabel(
  snapshot: CroplandWorkspaceSnapshot,
  currentUserId: string,
  role: 'farmer' | 'landowner',
): string {
  const plotsById = new Map<string, LandPlot>();
  for (const plot of snapshot.plots) plotsById.set(plot.id, plot);
  for (const plot of snapshot.marketPlots) plotsById.set(plot.id, plot);

  let matchedPlot: LandPlot | undefined;

  if (role === 'landowner') {
    matchedPlot = snapshot.plots.find((p) => p.ownerId === currentUserId);
  } else {
    const activeAgreement = snapshot.agreements.find(
      (a) => a.farmerId === currentUserId && a.status === 'active',
    );
    if (activeAgreement) {
      matchedPlot = plotsById.get(activeAgreement.landId);
    }
    if (!matchedPlot) {
      const farmerPlan = snapshot.plans.find((p) => p.farmerId === currentUserId);
      if (farmerPlan) {
        matchedPlot = plotsById.get(farmerPlan.landId);
      }
    }
    if (!matchedPlot) {
      matchedPlot = snapshot.plots.find((p) => p.ownerId === currentUserId);
    }
  }

  if (matchedPlot) {
    const region = snapshot.regions.find((r) => r.id === matchedPlot.regionId);
    if (region) {
      return `${region.regionName} · ${region.season || region.agroEcologicalZone}`;
    }
    if (matchedPlot.regionName) {
      return matchedPlot.regionName;
    }
  }

  const fallback = snapshot.regions[0];
  if (!fallback) return 'Sri Lanka · Cropland';
  return `${fallback.regionName} · ${fallback.season || fallback.agroEcologicalZone}`;
}

export function formatPersonContact(
  name?: string,
  phone?: string,
  fallbackLabel = 'Verified Farmer',
): string {
  const cleanName = name?.trim() ?? '';
  const cleanPhone = phone?.trim() ?? '';
  if (cleanName && cleanPhone) return `${cleanName} · ${cleanPhone}`;
  if (cleanName) return cleanName;
  if (cleanPhone) return `${fallbackLabel} · ${cleanPhone}`;
  return fallbackLabel;
}

export function formatFileSizeKb(bytes: number): string {
  if (bytes >= 1024 * 1024) {
    return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  }
  return `${Math.max(1, Math.round(bytes / 1024))} KB`;
}

export function diagnosticBadgeVariant(
  issueType: string,
  severity: string,
): 'success' | 'warning' | 'danger' | 'neutral' {
  const normalizedIssue = issueType.trim().toLowerCase();
  const normalizedSeverity = severity.trim().toLowerCase();
  if (
    normalizedIssue === 'none' ||
    normalizedIssue === 'healthy' ||
    normalizedSeverity === 'none'
  ) {
    return 'success';
  }
  if (normalizedSeverity === 'critical' || normalizedSeverity === 'high') {
    return 'danger';
  }
  if (normalizedSeverity === 'moderate' || normalizedSeverity === 'low') {
    return 'warning';
  }
  return 'neutral';
}
