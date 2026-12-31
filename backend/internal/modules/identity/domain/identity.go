package domain

import (
	"errors"
	"regexp"
	"strings"
	"time"
)

type Role string

const (
	RoleFarmer                 Role = "farmer"
	RoleLandowner              Role = "landowner"
	RoleBuyer                  Role = "buyer"
	RoleSeller                 Role = "seller"
	RoleTransportRequester     Role = "transport_requester"
	RoleVehicleOwner           Role = "vehicle_owner"
	RoleDriver                 Role = "driver"
	RoleWarehouseOperator      Role = "warehouse_operator"
	RoleFinancialInstitution   Role = "financial_institution"
	RoleRegulatoryAuthority    Role = "regulatory_authority"
	RoleExporter               Role = "exporter"
	RoleInputManufacturer      Role = "input_manufacturer"
	RoleSuperAdmin             Role = "super_admin"
	RoleDepartmentAdmin        Role = "department_admin"
	RoleAgricultureOfficer     Role = "agriculture_officer"
	RoleLandRegistryOfficer    Role = "land_registry_officer"
	RoleEnvironmentalOfficer   Role = "environmental_officer"
	RoleConsumerAffairsOfficer Role = "consumer_affairs_officer"
	RoleBankOfficer            Role = "bank_officer"
	RoleAuditor                Role = "auditor"
)

const MaxRegistrationRoles = 7

var ErrInvalidRole = errors.New("unsupported self-registration role")
var ErrAccountUnavailable = errors.New("account is unavailable")
var ErrRegistrationConflict = errors.New("registration conflicts with an existing account")
var ErrInvalidNIC = errors.New("enter a valid Sri Lankan NIC number")
var ErrNICConflict = errors.New("this NIC number is already registered to another account")
var ErrInvalidDOB = errors.New("enter a valid date of birth")
var ErrProfileSchemaNotReady = errors.New("profile database migration 020 has not been applied yet")

var sriLankanNICPattern = regexp.MustCompile(`^(?:\d{9}[VX]|\d{12})$`)

func NormalizeAndValidateNIC(raw string) (string, error) {
	nic := strings.ToUpper(strings.TrimSpace(raw))
	if nic == "" {
		return "", nil
	}
	if !sriLankanNICPattern.MatchString(nic) {
		return "", ErrInvalidNIC
	}
	return nic, nil
}

func NormalizeAndValidateDOB(raw string) (string, error) {
	dob := strings.TrimSpace(raw)
	if dob == "" {
		return "", nil
	}
	parsed, err := time.Parse("2006-01-02", dob)
	if err != nil {
		return "", ErrInvalidDOB
	}
	today := time.Now().UTC().Format("2006-01-02")
	if parsed.Format("2006-01-02") > today {
		return "", ErrInvalidDOB
	}
	return parsed.Format("2006-01-02"), nil
}

type ProfileUpdateInput struct {
	DisplayName string
	Email       string
	NICNo       string
	DateOfBirth string
	AddressLine string
	City        string
	District    string
}

func PublicRegistrationRole(value string) (Role, error) {
	role := Role(strings.TrimSpace(value))
	switch role {
	case RoleFarmer, RoleLandowner, RoleBuyer, RoleSeller, RoleVehicleOwner,
		RoleDriver, RoleWarehouseOperator:
		return role, nil
	default:
		return "", ErrInvalidRole
	}
}

func RegistrationRole(value string) (Role, error) {
	return PublicRegistrationRole(value)
}

func IsAssignableAdminRole(value string) bool {
	switch Role(strings.TrimSpace(value)) {
	case RoleDepartmentAdmin,
		RoleAgricultureOfficer,
		RoleLandRegistryOfficer,
		RoleEnvironmentalOfficer,
		RoleConsumerAffairsOfficer,
		RoleBankOfficer,
		RoleAuditor:
		return true
	default:
		return false
	}
}

type AdminAssignmentSummary struct {
	ID          string   `json:"id"`
	RoleCode    string   `json:"roleCode"`
	SectorID    string   `json:"sectorId,omitempty"`
	SectorCode  string   `json:"sectorCode,omitempty"`
	SectorName  string   `json:"sectorName,omitempty"`
	UnitID      string   `json:"unitId,omitempty"`
	UnitName    string   `json:"unitName,omitempty"`
	UnitType    string   `json:"unitType,omitempty"`
	ScopeLevel  string   `json:"scopeLevel"`
	Permissions []string `json:"permissions"`
	Status      string   `json:"status"`
}

type Profile struct {
	ID           string                   `json:"id"`
	DisplayName  string                   `json:"name"`
	Email        string                   `json:"email,omitempty"`
	Phone        string                   `json:"mobile"`
	NICNo        string                   `json:"nicNo,omitempty"`
	DateOfBirth  string                   `json:"dateOfBirth,omitempty"`
	AddressLine  string                   `json:"addressLine,omitempty"`
	City         string                   `json:"city,omitempty"`
	District     string                   `json:"district,omitempty"`
	AccountType  string                   `json:"accountType,omitempty"`
	RegisteredAt *time.Time               `json:"registeredAt,omitempty"`
	Status       string                   `json:"status"`
	Roles        []string                 `json:"roles"`
	Permissions  []string                 `json:"permissions"`
	Assignments  []AdminAssignmentSummary `json:"assignments,omitempty"`
}

func (p Profile) CanAccessBusiness() bool { return p.Status == "active" }

func (p Profile) HasRole(role Role) bool {
	for _, assigned := range p.Roles {
		if assigned == string(role) {
			return true
		}
	}
	return false
}

// PostLoginRedirect returns the backend-authoritative destination for normal
// AgriTech authentication based on the user's database-backed roles.
func (p Profile) PostLoginRedirect() string {
	switch {
	case p.HasRole(RoleSuperAdmin):
		return "/super-admin/dashboard"
	case p.HasRole(RoleDepartmentAdmin):
		return "/dashboard/governance"
	case p.HasRole(RoleAgricultureOfficer), p.HasRole(RoleLandRegistryOfficer), p.HasRole(RoleEnvironmentalOfficer):
		return "/dashboard/cropland"
	case p.HasRole(RoleConsumerAffairsOfficer):
		return "/dashboard/market"
	case p.HasRole(RoleBankOfficer), p.HasRole(RoleFinancialInstitution):
		return "/dashboard/payment"
	case p.HasRole(RoleAuditor), p.HasRole(RoleRegulatoryAuthority):
		return "/dashboard/governance"
	case p.HasRole(RoleDriver), p.HasRole(RoleVehicleOwner), p.HasRole(RoleTransportRequester):
		return "/dashboard/logistics"
	case p.HasRole(RoleWarehouseOperator):
		return "/dashboard/inventory"
	default:
		return "/dashboard"
	}
}
