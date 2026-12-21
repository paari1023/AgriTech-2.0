export type RoleOption = {
  label: string;
  code: string;
};

export const publicRegistrationRoleCodes = [
  'farmer',
  'landowner',
  'seller',
  'buyer',
  'vehicle_owner',
  'driver',
  'warehouse_operator',
] as const;

export type PublicRegistrationRole = (typeof publicRegistrationRoleCodes)[number];

export const publicRegistrationRoleOptions = [
  { label: 'Farmer', code: 'farmer' },
  { label: 'Landowner', code: 'landowner' },
  { label: 'Seller', code: 'seller' },
  { label: 'Buyer', code: 'buyer' },
  { label: 'Vehicle Owner', code: 'vehicle_owner' },
  { label: 'Driver', code: 'driver' },
  { label: 'Storage Facility Provider', code: 'warehouse_operator' },
] as const satisfies readonly RoleOption[];

const existingRoleOptions: RoleOption[] = [
  { label: 'Transport Requester', code: 'transport_requester' },
  { label: 'Financial Institution', code: 'financial_institution' },
  { label: 'Regulatory Authority', code: 'regulatory_authority' },
  { label: 'Exporter', code: 'exporter' },
  { label: 'Input Manufacturer', code: 'input_manufacturer' },
  { label: 'Super Admin', code: 'super_admin' },
  { label: 'Department Admin', code: 'department_admin' },
  { label: 'Agriculture Officer', code: 'agriculture_officer' },
  { label: 'Land Registry Officer', code: 'land_registry_officer' },
  { label: 'Environmental Officer', code: 'environmental_officer' },
  { label: 'Consumer Affairs Officer', code: 'consumer_affairs_officer' },
  { label: 'Bank Officer', code: 'bank_officer' },
  { label: 'Auditor', code: 'auditor' },
];

export const roleLabels: Record<string, string> = Object.fromEntries(
  [...publicRegistrationRoleOptions, ...existingRoleOptions].map((role) => [role.code, role.label]),
);

export function sanitizePublicRegistrationRoles(
  values: string | string[] | undefined,
): PublicRegistrationRole[] {
  const requested = Array.isArray(values) ? values : values ? [values] : [];
  const allowed = new Set<string>(publicRegistrationRoleCodes);
  return [...new Set(requested.flatMap((value) => value.split(',')))].filter(
    (role): role is PublicRegistrationRole => allowed.has(role),
  );
}

export const CONSENT_TEXT =
  'By continuing, you agree to receive a verification SMS. Google processes your phone number for authentication and abuse prevention. Standard message rates may apply.';
