export type AdminOverviewStats = {
  totalAdministrators: number;
  activeAdministrators: number;
  suspendedAdministrators: number;
  pendingInvitations: number;
  pendingAccessRequests: number;
  activeSectors: number;
  totalUnits: number;
};

export type AdminSector = {
  id: string;
  code: string;
  name: string;
  description: string;
  status: 'active' | 'inactive';
  roleCodes: string[];
  unitCount: number;
  adminCount: number;
  createdAt: string;
  updatedAt: string;
};

export type AdminUnit = {
  id: string;
  sectorId: string;
  sectorCode: string;
  sectorName: string;
  unitType: string;
  code: string;
  name: string;
  description: string;
  status: 'active' | 'inactive';
  adminCount: number;
  createdAt: string;
  updatedAt: string;
};

export type RoleDefinition = {
  code: string;
  description: string;
  permissions: string[];
  sectorCodes: string[];
};

export type PermissionDefinition = {
  code: string;
  description: string;
};

export type RolesAndPermissionsCatalog = {
  roles: RoleDefinition[];
  permissions: PermissionDefinition[];
};

export type AdminDirectoryEntry = {
  userId: string;
  assignmentId?: string;
  name: string;
  email: string;
  mobile: string;
  roleCode: string;
  sectorId?: string;
  sectorName: string;
  unitId?: string;
  unitName?: string;
  unitType?: string;
  scopeLevel: 'platform' | 'sector' | 'unit';
  permissions: string[];
  accountStatus: string;
  assignmentStatus: 'active' | 'suspended' | 'revoked';
  onboardingStatus: string;
  lastActivityAt?: string;
  assignedAt?: string;
};

export type AdminInvitation = {
  id: string;
  email: string;
  roleCode: string;
  sectorId: string;
  sectorName: string;
  unitId?: string;
  unitName?: string;
  unitType?: string;
  scopeLevel: 'sector' | 'unit';
  permissions: string[];
  status: 'pending' | 'accepted' | 'expired' | 'revoked';
  invitedByName: string;
  createdAt: string;
  lastSentAt: string;
  expiresAt: string;
  acceptedAt?: string;
  revokedAt?: string;
};

export type InvitationDispatchResult = {
  id: string;
  email: string;
  expiresAt: string;
  deliveryStatus:
    | 'sent'
    | 'smtp_not_configured'
    | 'firebase_not_configured'
    | 'quota_exceeded'
    | 'delivery_failed';
  deliveryChannel?: 'smtp' | 'firebase_email_link';
  deliveryDetail?: string;
  onboardingUrl?: string;
};

export type InvitationPreview = {
  id: string;
  email: string;
  roleCode: string;
  sectorName: string;
  unitName?: string;
  unitType?: string;
  scopeLevel: 'sector' | 'unit';
  permissions: string[];
  status: 'pending' | 'accepted' | 'expired' | 'revoked';
  expiresAt: string;
  existingAccount: boolean;
  emailVerificationRequired?: boolean;
  deliveryChannel?: 'smtp' | 'firebase_email_link';
};

export type InvitationEmailVerification = {
  emailProof: string;
  email: string;
  expiresAt: string;
};

export type AccessRequest = {
  id: string;
  userId: string;
  requesterName: string;
  requesterEmail: string;
  requesterMobile: string;
  requestedSectorId: string;
  requestedSectorName: string;
  requestedUnitId?: string;
  requestedUnitName?: string;
  requestedRoleCode: string;
  justification: string;
  status: 'pending' | 'approved' | 'rejected';
  reviewedByName?: string;
  reviewedAt?: string;
  assignedUnitId?: string;
  assignedUnitName?: string;
  assignedPermissions: string[];
  rejectionReason?: string;
  createdAt: string;
};

export type ActiveSectorOption = {
  id: string;
  code: string;
  name: string;
  roleCodes: string[];
  units: { id: string; name: string; unitType: string }[];
};

export type AuditLogEntry = {
  id: string;
  actorId?: string;
  actorName: string;
  actorEmail?: string;
  actionType: string;
  entityReference: string;
  actionTime: string;
  oldValue?: Record<string, unknown>;
  newValue?: Record<string, unknown>;
};

export type SuperAdminOverviewResponse = {
  stats: AdminOverviewStats;
  recentActivity: AuditLogEntry[];
};
