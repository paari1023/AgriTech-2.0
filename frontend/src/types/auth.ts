export const ROLE_CODES = [
  'farmer',
  'landowner',
  'buyer',
  'seller',
  'transport_requester',
  'vehicle_owner',
  'driver',
  'warehouse_operator',
  'financial_institution',
  'regulatory_authority',
  'exporter',
  'input_manufacturer',
  'super_admin',
  'department_admin',
  'agriculture_officer',
  'land_registry_officer',
  'environmental_officer',
  'consumer_affairs_officer',
  'bank_officer',
  'auditor',
] as const;

export type RoleCode = (typeof ROLE_CODES)[number];

export type AdminAssignmentSummary = {
  id: string;
  roleCode: string;
  sectorId?: string;
  sectorCode?: string;
  sectorName?: string;
  unitId?: string;
  unitName?: string;
  unitType?: string;
  scopeLevel: 'platform' | 'sector' | 'unit';
  permissions: string[];
  status: 'active' | 'suspended' | 'revoked';
};

export type UserProfile = {
  id: string;
  name: string;
  email?: string;
  mobile: string;
  nicNo?: string;
  dateOfBirth?: string;
  gender?: string;
  addressLine?: string;
  city?: string;
  district?: string;
  accountType?: string;
  registeredAt?: string;
  status: string;
  nicNo?: string;
  nicVerified?: boolean;
  roles: string[];
  permissions: string[];
  assignments?: AdminAssignmentSummary[];
};

export type AuthConfig = {
  authBackend: 'go';
  otpProvider: 'firebase';
  otpLength: number;
  otpConfigured: boolean;
};

export type AvailabilityResponse = {
  available: boolean;
};

export type PhoneChallenge = {
  challenge: string;
  mobile: string;
  developmentRoleAssignmentAllowed: boolean;
};

export type AuthSuccess = {
  user: UserProfile;
  redirect: string;
};

export type MeResponse = {
  user: UserProfile;
};
