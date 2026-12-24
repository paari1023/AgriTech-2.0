package database

import (
	"os"
	"path/filepath"
	"strings"
	"testing"
)

func TestAgriAndLandRegistryMigration017MaintainsRLSAndLeastPrivilege(t *testing.T) {
	path := filepath.Join("..", "..", "..", "database", "migrations", "017_agri_and_land_registry_portals.sql")
	raw, err := os.ReadFile(path)
	if err != nil {
		t.Fatal(err)
	}
	sql := normalizeSQL(string(raw))

	for _, required := range []string{
		"if current_user in ('agritech_runtime', 'agritech_api', 'anon', 'authenticated', 'service_role') then",
		"create table if not exists governance.farmer_verifications",
		"alter table governance.farmer_verifications enable row level security",
		"alter table governance.farmer_verifications force row level security",
		"create table if not exists governance.field_inspections",
		"alter table governance.field_inspections enable row level security",
		"alter table governance.field_inspections force row level security",
		"create table if not exists governance.assistance_requests",
		"alter table governance.assistance_requests enable row level security",
		"alter table governance.assistance_requests force row level security",
		"create table if not exists governance.land_verification_history",
		"alter table governance.land_verification_history enable row level security",
		"alter table governance.land_verification_history force row level security",
		"create table if not exists governance.land_ownership_transfers",
		"alter table governance.land_ownership_transfers enable row level security",
		"alter table governance.land_ownership_transfers force row level security",
		"create policy land_verification_history_read on governance.land_verification_history",
		"'land_registry_officer', 'agriculture_officer', 'bank_officer', 'auditor'",
	} {
		if !strings.Contains(sql, required) {
			t.Errorf("migration 017 is missing required security constraint %q", required)
		}
	}

	for _, forbidden := range []string{
		"grant all on",
		"grant delete on",
		"grant truncate on",
		"grant select, insert, update, delete",
		"grant update on governance.land_verification_history",
		"disable row level security",
		"bypassrls",
	} {
		if strings.Contains(sql, forbidden) {
			t.Errorf("migration 017 contains forbidden broad or unsafe privilege %q", forbidden)
		}
	}
}
