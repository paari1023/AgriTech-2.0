package database

import (
	"os"
	"path/filepath"
	"strings"
	"testing"
)

func TestComplianceAndFinanceMigration018MaintainsRLSAndConsentSecurity(t *testing.T) {
	path := filepath.Join("..", "..", "..", "database", "migrations", "018_environmental_and_bank_portals.sql")
	raw, err := os.ReadFile(path)
	if err != nil {
		t.Fatal(err)
	}
	sql := normalizeSQL(string(raw))

	for _, required := range []string{
		"if current_user in ('agritech_runtime', 'agritech_api', 'anon', 'authenticated', 'service_role') then",
		"create table if not exists governance.environmental_permits",
		"alter table governance.environmental_permits force row level security",
		"create table if not exists governance.environmental_inspections",
		"alter table governance.environmental_inspections force row level security",
		"create table if not exists governance.environmental_monitoring_logs",
		"alter table governance.environmental_monitoring_logs force row level security",
		"create table if not exists governance.environmental_violations",
		"alter table governance.environmental_violations force row level security",
		"alter table governance.financial_plans force row level security",
		"alter table governance.credit_assessments force row level security",
		"alter table governance.finance_applications force row level security",
		"alter table governance.data_access_consents force row level security",
		"create policy bank_officer_read_consents on governance.data_access_consents",
	} {
		if !strings.Contains(sql, required) {
			t.Errorf("migration 018 is missing required security constraint %q", required)
		}
	}

	for _, forbidden := range []string{
		"grant all on",
		"grant delete on",
		"grant truncate on",
		"grant select, insert, update, delete",
		"grant update on governance.data_access_consents",
		"grant delete on governance.data_access_consents",
		"disable row level security",
		"bypassrls",
	} {
		if strings.Contains(sql, forbidden) {
			t.Errorf("migration 018 contains forbidden broad or unsafe privilege %q", forbidden)
		}
	}
}
