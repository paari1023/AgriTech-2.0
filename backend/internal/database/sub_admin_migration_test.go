package database

import (
	"os"
	"path/filepath"
	"strings"
	"testing"
)

func TestSubAdminGovernancePortalsMigration015MaintainsRLSAndReadOnlyAuditor(t *testing.T) {
	path := filepath.Join("..", "..", "..", "database", "migrations", "015_sub_admin_governance_portals.sql")
	raw, err := os.ReadFile(path)
	if err != nil {
		t.Fatal(err)
	}
	sql := normalizeSQL(string(raw))

	for _, required := range []string{
		"if current_user in ('agritech_runtime', 'agritech_api', 'anon', 'authenticated', 'service_role') then",
		"create or replace function identity.assert_department_admin(",
		"create or replace function identity.dept_admin_in_scope(",
		"create or replace function identity.resolve_actor_summaries(",
		"create or replace function identity.dept_admin_overview_stats(p_actor_id uuid)",
		"create or replace function identity.dept_admin_list_units(p_actor_id uuid)",
		"create or replace function identity.dept_admin_list_staff(",
		"create or replace function identity.dept_admin_set_staff_status(",
		"create or replace function identity.dept_admin_list_access_requests(",
		"create or replace function identity.dept_admin_review_access_request(",
		"revoke all on function identity.assert_department_admin(uuid, text) from public, anon, authenticated, service_role, agritech_runtime, agritech_api",
		"revoke all on function identity.dept_admin_in_scope(uuid, uuid, uuid) from public, anon, authenticated, service_role, agritech_runtime, agritech_api",
		"create or replace function market.is_active_consumer_affairs_officer()",
		"create policy consumer_affairs_select_price_records on market.price_records",
		"create policy consumer_affairs_insert_price_records on market.price_records",
		"create policy consumer_affairs_update_price_records on market.price_records",
		"create or replace function governance.current_actor_has_active_role(p_roles text[])",
		"create or replace function governance.record_sub_admin_audit(",
		"revoke insert, update, delete, truncate on table governance.audit_logs, governance.reports, governance.anomalies from agritech_runtime",
		"create policy auditor_read_audit_logs on governance.audit_logs for select to agritech_runtime",
		"create policy auditor_read_reports on governance.reports for select to agritech_runtime",
		"create policy auditor_read_anomalies on governance.anomalies for select to agritech_runtime",
		"create or replace function payment.is_active_auditor()",
		"create policy auditor_read_transactions on payment.transactions for select to agritech_runtime",
	} {
		if !strings.Contains(sql, required) {
			t.Errorf("migration 015 is missing required security constraint %q", required)
		}
	}

	for _, forbidden := range []string{
		"grant all on",
		"grant delete on",
		"grant truncate on",
		"grant select, insert, update, delete",
		"disable row level security",
		"bypassrls",
		"grant select on identity.admin_",
		"grant update on identity.admin_",
		"grant insert on governance.audit_logs",
		"grant update on governance.audit_logs",
		"grant insert on payment.transactions",
		"grant update on payment.transactions",
	} {
		if strings.Contains(sql, forbidden) {
			t.Errorf("migration 015 contains forbidden broad or unsafe privilege %q", forbidden)
		}
	}

	// Ensure auditor is explicitly excluded from governance.record_sub_admin_audit.
	auditFnStart := strings.Index(sql, "create or replace function governance.record_sub_admin_audit")
	auditFnEnd := strings.Index(sql[auditFnStart:], "revoke all on function governance.record_sub_admin_audit")
	if auditFnStart < 0 || auditFnEnd <= 0 {
		t.Fatal("migration 015 is missing governance.record_sub_admin_audit definition")
	}
	auditFnBody := sql[auditFnStart : auditFnStart+auditFnEnd]
	if strings.Contains(auditFnBody, "'auditor'") {
		t.Error("governance.record_sub_admin_audit must never authorize the read-only auditor role")
	}
}
