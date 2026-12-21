import type { RoleCode } from '@/types/auth';
import type {
  AgreementType,
  ExtentUnit,
  GrowthStage,
  InputType,
  InputUnit,
  IrrigationSource,
  LeafDiscoloration,
  QualityGrade,
  SeasonCode,
  SoilType,
  TaskType,
} from '@/types/cropland';

export type CroplandTab = 'plots' | 'leasing' | 'planning' | 'monitoring';

export const CROPLAND_TABS: { key: CroplandTab; label: string }[] = [
  { key: 'plots', label: 'Land & Verification' },
  { key: 'leasing', label: 'Leasing & Agreements' },
  { key: 'planning', label: 'Cultivation Plans' },
  { key: 'monitoring', label: 'Crop Growth & Harvests' },
];

export function defaultTabForRole(role: RoleCode | null): CroplandTab {
  switch (role) {
    case 'land_registry_officer':
    case 'environmental_officer':
    case 'landowner':
      return 'plots';
    case 'agriculture_officer':
      return 'planning';
    case 'farmer':
    default:
      return 'plots';
  }
}

export function visibleTabsForRole(role: RoleCode | null): CroplandTab[] {
  switch (role) {
    case 'land_registry_officer':
      return ['plots', 'leasing'];
    case 'environmental_officer':
      return ['plots'];
    case 'agriculture_officer':
      return ['planning', 'monitoring', 'plots', 'leasing'];
    case 'landowner':
      return ['plots', 'leasing', 'planning', 'monitoring'];
    case 'farmer':
    default:
      return ['plots', 'leasing', 'planning', 'monitoring'];
  }
}

export const SOIL_TYPE_LABELS: Record<SoilType, string> = {
  clay: 'Clay',
  loamy: 'Loamy',
  sandy_loam: 'Sandy Loam',
  alluvial: 'Alluvial',
  peaty: 'Peaty',
  reddish_brown_earth: 'Reddish Brown Earth',
};

export const IRRIGATION_LABELS: Record<IrrigationSource, string> = {
  rainfed: 'Rainfed',
  canal: 'Canal Irrigation',
  well: 'Agro-Well / Tube Well',
  drip: 'Drip / Micro-Irrigation',
  reservoir: 'Tank / Reservoir',
};

export const EXTENT_UNIT_LABELS: Record<ExtentUnit, string> = {
  acres: 'Acres',
  hectares: 'Hectares',
  perches: 'Perches',
};

export const AGREEMENT_TYPE_LABELS: Record<AgreementType, string> = {
  fixed_lease: 'Fixed Lease Fee',
  profit_share: 'Harvest Profit Share',
  hybrid: 'Hybrid (Fixed + Profit Share)',
};

export const SEASON_OPTIONS: SeasonCode[] = ['Maha', 'Yala', 'Inter-Season', 'All-Year'];

export const GROWTH_STAGE_LABELS: Record<GrowthStage, string> = {
  germination: 'Germination',
  vegetative: 'Vegetative',
  flowering: 'Flowering',
  fruiting: 'Fruiting / Podding',
  maturation: 'Maturation',
  harvest_ready: 'Harvest Ready',
  harvested: 'Harvested',
};

export const OBSERVATION_STAGES: Exclude<GrowthStage, 'harvested'>[] = [
  'germination',
  'vegetative',
  'flowering',
  'fruiting',
  'maturation',
  'harvest_ready',
];

export const DISCOLORATION_LABELS: Record<LeafDiscoloration, string> = {
  none: 'None (Normal green)',
  yellowing: 'Yellowing / Chlorosis',
  brown_spots: 'Brown Spots / Blight Lesions',
  black_lesions: 'Dark / Necrotic Lesions',
  white_powder: 'White Powdery Coating',
  mosaic: 'Mottled / Mosaic Pattern',
};

export const QUALITY_GRADE_LABELS: Record<QualityGrade, string> = {
  A: 'Grade A (Export / Premium)',
  B: 'Grade B (Standard Market)',
  C: 'Grade C (Processing)',
  rejected: 'Rejected / Culled',
};

export const TASK_TYPE_LABELS: Record<TaskType, string> = {
  land_prep: 'Land Preparation',
  planting: 'Planting',
  fertilizer: 'Fertilizer Top-Dressing',
  irrigation: 'Irrigation Check',
  scouting: 'Pest & Disease Scouting',
  harvest_window: 'Harvest Prep & PHI Audit',
  custom: 'Custom Field Task',
};

export const INPUT_TYPE_LABELS: Record<InputType, string> = {
  seed: 'Seed / Planting Material',
  fertilizer: 'Fertilizer / Nutrient',
  pesticide: 'Pesticide / Chemical',
  bio_control: 'Bio-Control / Organic IPM',
};

export const INPUT_UNIT_OPTIONS: InputUnit[] = ['kg', 'g', 'l', 'ml', 'packets'];

export function formatStatusBadge(value: string): string {
  return value.replace(/_/g, ' ').replace(/\b\w/g, (letter) => letter.toUpperCase());
}
