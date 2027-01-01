export type ExtentUnit = 'acres' | 'hectares' | 'perches';

export type SoilType =
  'clay' | 'loamy' | 'sandy_loam' | 'alluvial' | 'peaty' | 'reddish_brown_earth';

export type IrrigationSource = 'rainfed' | 'canal' | 'well' | 'drip' | 'reservoir';

export type OwnershipStatus = 'pending' | 'verified' | 'rejected';

export type SuitabilityStatus = 'pending' | 'approved' | 'restricted' | 'rejected';

export type PlotVerificationStatus = 'pending' | 'partially_verified' | 'verified' | 'rejected';

export type AgreementType = 'fixed_lease' | 'profit_share' | 'hybrid';

export type AgreementStatus = 'pending' | 'active' | 'rejected' | 'withdrawn' | 'completed';

export type SeasonCode = 'Maha' | 'Yala' | 'Inter-Season' | 'All-Year';

export type PlanApprovalStatus =
  'draft' | 'pending' | 'submitted' | 'revision_requested' | 'approved' | 'rejected';

export type GrowthStage =
  | 'germination'
  | 'vegetative'
  | 'flowering'
  | 'fruiting'
  | 'maturation'
  | 'harvest_ready'
  | 'harvested';

export type CropHealthStatus = 'healthy' | 'watch' | 'diseased' | 'critical';

export type CropAlertLevel =
  'none' | 'upcoming_harvest' | 'harvest_due' | 'overdue_harvest' | 'disease_alert';

export type LeafDiscoloration =
  'none' | 'yellowing' | 'brown_spots' | 'black_lesions' | 'white_powder' | 'mosaic';

export type QualityGrade = 'A' | 'B' | 'C' | 'rejected';

export type HarvestStatus = 'partial' | 'completed';

export type RegionProfile = {
  id: string;
  regionName: string;
  season: string;
  phLevel: number;
  nutrientProfile: Record<string, string>;
  avgYieldKgPerAcre: number;
  localDemandQtyKg: number;
  agroEcologicalZone: string;
  climateSummary: string;
};

export type CropProfile = {
  id: string;
  regionId: string;
  cropName: string;
  recommendedVarieties: string[];
  standardDaysToHarvest: number;
  expectedYieldPerAcreKg: number;
  optimalSoilTypes: string[];
  waterRequirement: string;
};

export type LandPlot = {
  id: string;
  ownerId: string;
  ownerName?: string;
  ownerPhone?: string;
  regionId: string;
  regionName?: string;
  title: string;
  parcelReference?: string;
  deedReference?: string;
  locationAddress: string;
  addressLine1?: string;
  addressLine2?: string;
  addressCity?: string;
  addressPostalCode?: string;
  locationPlaceId?: string;
  extent: number;
  extentUnit: ExtentUnit;
  soilType: SoilType;
  irrigationSource: IrrigationSource;
  description: string;
  landRegistrationDocName?: string;
  landRegistrationDocMime?: string;
  landRegistrationDocSha256?: string;
  landOwnershipDocName?: string;
  landOwnershipDocMime?: string;
  landOwnershipDocSha256?: string;
  ownershipStatus: OwnershipStatus;
  ownershipReviewedBy?: string;
  ownershipReviewedAt?: string;
  ownershipNotes: string;
  suitabilityStatus: SuitabilityStatus;
  suitabilityReviewedBy?: string;
  suitabilityReviewedAt?: string;
  suitabilityNotes: string;
  verificationStatus: PlotVerificationStatus;
  verifiedDate?: string;
  availability: boolean;
  leaseRateLkr: number;
  minLeaseMonths: number;
  maxLeaseMonths: number;
  createdAt: string;
  updatedAt: string;
};

export type LandAgreement = {
  id: string;
  landId: string;
  plotTitle?: string;
  parcelReference?: string;
  plotOwnerId?: string;
  plotOwnerName?: string;
  plotOwnerPhone?: string;
  extentUnit?: ExtentUnit;
  farmerId: string;
  farmerName?: string;
  farmerPhone?: string;
  agreementType: AgreementType;
  requestedExtent: number;
  leaseMonths: number;
  startDate: string;
  endDate: string;
  proposedCrop: string;
  description: string;
  agreedDate?: string;
  status: AgreementStatus;
  profitSharePercentage: number;
  fixedAmountLkr: number;
  ownerNotes: string;
  decidedAt?: string;
  createdAt: string;
  updatedAt: string;
};

export type CultivationPlan = {
  id: string;
  landId: string;
  plotTitle?: string;
  parcelReference?: string;
  extentUnit?: ExtentUnit;
  farmerId: string;
  agreementId?: string;
  title: string;
  season: SeasonCode;
  cropProfileId?: string;
  selectedCropName: string;
  selectedVariety: string;
  aiSuggestedCrop: string;
  aiRecommendationScore: number;
  plantingStartDate: string;
  plantingEndDate: string;
  cultivableExtent: number;
  expectedYieldKg: number;
  irrigationPlan: string;
  fertilizerPlan: string;
  farmerNotes: string;
  approvalStatus: PlanApprovalStatus;
  approvedDate?: string;
  reviewedBy?: string;
  reviewedAt?: string;
  officerNotes: string;
  revisionNumber: number;
  createdAt: string;
  updatedAt: string;
};

export type CropRecommendation = {
  cropProfileId: string;
  cropName: string;
  recommendedVarieties: string[];
  score: number;
  standardDaysToHarvest: number;
  expectedYieldKg: number;
  waterRequirement: string;
  rationale: string;
};

export type Crop = {
  id: string;
  planId: string;
  planTitle?: string;
  landId?: string;
  plotTitle?: string;
  extentUnit?: ExtentUnit;
  farmerId?: string;
  cropProfileId?: string;
  cropName: string;
  variety: string;
  plantedExtent: number;
  plantedDate: string;
  daysToHarvest: number;
  expectedHarvestDate: string;
  predictedYieldKg: number;
  growthStage: GrowthStage;
  healthStatus: CropHealthStatus;
  alertLevel: CropAlertLevel;
  alertMessage: string;
  createdAt: string;
  updatedAt: string;
};

export type CropObservation = {
  id: string;
  cropId: string;
  recordedBy: string;
  observedDate: string;
  stageObserved: GrowthStage;
  imagePath: string;
  photoDataUrl?: string;
  photoMimeType?: string;
  photoSha256?: string;
  leafDiscoloration: LeafDiscoloration;
  lesionCoveragePct: number;
  canopyVigorPct: number;
  issueType: string;
  severity: string;
  aiDetectionScore: number;
  recommendedAction: string;
  notes: string;
};

export type Harvest = {
  id: string;
  cropId: string;
  recordedBy: string;
  batchReference: string;
  predictedQtyKg: number;
  actualQtyKg: number;
  lossQtyKg: number;
  harvestDate: string;
  qualityGrade: QualityGrade;
  surplusQtyKg: number;
  harvestStatus: HarvestStatus;
  unit: 'kg' | 'mt';
  notes: string;
  createdAt: string;
};

export type CroplandAlert = {
  cropId: string;
  cropName: string;
  variety: string;
  plotTitle: string;
  growthStage: GrowthStage;
  healthStatus: CropHealthStatus;
  alertLevel: CropAlertLevel;
  alertMessage: string;
  expectedHarvestDate: string;
  predictedYieldKg: number;
  daysRemaining: number;
};

export type CroplandWorkspaceSnapshot = {
  regions: RegionProfile[];
  cropProfiles: CropProfile[];
  plots: LandPlot[];
  marketPlots: LandPlot[];
  agreements: LandAgreement[];
  plans: CultivationPlan[];
  crops: Crop[];
  alerts: CroplandAlert[];
};

export type TaskType =
  'land_prep' | 'planting' | 'fertilizer' | 'irrigation' | 'scouting' | 'harvest_window' | 'custom';

export type TaskStatus = 'pending' | 'completed' | 'overdue';

export type AgronomicTask = {
  id: string;
  cropId: string;
  createdBy: string;
  taskType: TaskType;
  title: string;
  description: string;
  dueDate: string;
  status: TaskStatus;
  autoGenerated: boolean;
  completedAt?: string;
  createdAt: string;
  updatedAt: string;
};

export type SoilReading = {
  id: string;
  landId: string;
  recordedBy: string;
  phLevel: number;
  moisturePct: number;
  npkNotes: string;
  recordedAt: string;
  createdAt: string;
};

export type InputType = 'seed' | 'fertilizer' | 'pesticide' | 'bio_control';

export type InputUnit = 'kg' | 'g' | 'l' | 'ml' | 'packets';

export type InputApplication = {
  id: string;
  cropId: string;
  recordedBy: string;
  inputType: InputType;
  productName: string;
  quantity: number;
  unit: InputUnit;
  appliedDate: string;
  preHarvestIntervalDays: number;
  safeHarvestDate: string;
  notes: string;
  phiActive: boolean;
  phiRemainingDays: number;
  createdAt: string;
};

export type PHIStatus = {
  clear: boolean;
  latestSafeHarvestDate?: string;
  remainingDays: number;
  blockingProduct?: string;
  blockingApplicationId?: string;
};

export type StageMilestone = {
  stage: 'seedling' | 'vegetative' | 'flowering' | 'maturity';
  label: string;
  status: 'completed' | 'current' | 'upcoming';
  reachedAt?: string;
  summary: string;
};

export type TimelineTrendPoint = {
  observationId: string;
  observedDate: string;
  stageObserved: GrowthStage;
  milestoneStage: string;
  canopyVigorPct: number;
  lesionCoveragePct: number;
  issueType: string;
  severity: string;
  predictedHarvestDate: string;
  predictedYieldKg: number;
};

export type CropTimeline = {
  crop: Crop;
  phiStatus: PHIStatus;
  milestones: StageMilestone[];
  trends: TimelineTrendPoint[];
  observations: CropObservation[];
};

export type HarvestPassport = {
  passportVersion: string;
  generatedAt: string;
  harvest: Harvest;
  crop: {
    cropId: string;
    cropName: string;
    variety: string;
    plantedDate: string;
    plantedExtent: number;
    extentUnit: string;
    growthStage: GrowthStage;
    healthStatus: CropHealthStatus;
  };
  plot: {
    landId: string;
    title: string;
    parcelReference: string;
    deedReference: string;
    regionName: string;
    locationAddress: string;
    soilType: string;
    irrigationSource: string;
    ownershipStatus: OwnershipStatus;
    suitabilityStatus: SuitabilityStatus;
    verificationStatus: PlotVerificationStatus;
    verifiedDate?: string;
    latestSoilReading?: SoilReading;
  };
  cultivationPlan: {
    planId: string;
    title: string;
    season: SeasonCode;
    approvalStatus: PlanApprovalStatus;
    approvedDate?: string;
    aiSuggestedCrop: string;
    aiRecommendationScore: number;
    revisionNumber: number;
  };
  inputCompliance: {
    totalApplications: number;
    pesticideApplications: number;
    latestSafeHarvestDate?: string;
    phiCompliantAtHarvest: boolean;
    applications: InputApplication[];
  };
  healthHistory: {
    observationCount: number;
    detectedIssues: string[];
    maxSeverity: string;
    latestCanopyVigorPct: number;
    readyForDownstream: boolean;
  };
};
