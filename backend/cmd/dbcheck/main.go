package main

import (
	"context"
	"fmt"
	"os"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/paari1023/AgriTech/backend/internal/config"
	"github.com/paari1023/AgriTech/backend/internal/database"
)

func main() {
	_, databaseURLFromEnvironment := os.LookupEnv("DATABASE_URL")
	cfg, err := config.Load()
	if err != nil {
		fmt.Fprintln(os.Stderr, err)
		os.Exit(1)
	}
	if cfg.DatabaseURL == "" {
		fmt.Fprintln(os.Stderr, "DATABASE_URL is required")
		os.Exit(1)
	}
	source := "root .env"
	if databaseURLFromEnvironment {
		source = "process environment"
	}
	parsed, err := config.ParseDatabaseURL(cfg.DatabaseURL)
	if err != nil {
		fmt.Fprintln(os.Stderr, err)
		os.Exit(1)
	}
	fmt.Printf("DATABASE_URL source: %s\nPostgreSQL endpoint: %s:%d/%s\nTLS verification: required (TLS 1.2 minimum)\nCustom CA configured: %t\n",
		source, parsed.Host, parsed.Port, parsed.Database, cfg.DatabaseCACert != "")
	ctx, cancel := context.WithTimeout(context.Background(), 8*time.Second)
	defer cancel()
	status, err := database.CheckConnectivity(ctx, cfg.DatabaseURL, cfg.DatabaseCACert)
	if err != nil {
		fmt.Fprintln(os.Stderr, err)
		os.Exit(1)
	}
	fmt.Printf("database reachable: %t\nnon-superuser: %t\nRLS bypass disabled: %t\napplication schemas and tables not owned: %t\nno role administration: %t\nno database creation: %t\nno replication: %t\nno privileged memberships: %t\nagritech_runtime restricted: %t\nagritech_runtime membership ready: %t\n",
		status.Reachable, status.NonSuperuser, status.RLSNotBypassed, status.DoesNotOwnTables,
		status.NoRoleAdministration, status.NoDatabaseCreation, status.NoReplication,
		status.NoPrivilegedMemberships, status.RuntimeRoleRestricted, status.RuntimeRoleReady)
	if !status.NonSuperuser || !status.RLSNotBypassed || !status.DoesNotOwnTables ||
		!status.NoRoleAdministration || !status.NoDatabaseCreation || !status.NoReplication ||
		!status.NoPrivilegedMemberships || !status.RuntimeRoleRestricted || !status.RuntimeRoleReady {
		os.Exit(2)
	}
	if len(os.Args) > 1 && os.Args[1] == "--inspect-schema" {
		inspectSchema(context.Background(), cfg)
	}
}

func inspectSchema(ctx context.Context, cfg config.Config) {
	pool, err := database.Open(ctx, cfg.DatabaseURL, cfg.DatabaseCACert)
	if err != nil {
		fmt.Fprintf(os.Stderr, "schema inspection database open failed: %v\n", err)
		os.Exit(3)
	}
	defer pool.Close()

	queries := []struct {
		name  string
		query string
	}{
		{"market table", `select to_regclass('market.market_listings') is not null`},
		{"market required columns", `
			select count(*) = 8 from (
				select column_name from information_schema.columns
				where table_schema='market' and table_name='market_listings'
				  and column_name in ('product_name','category','variety','quality_grade','location','minimum_order_qty','harvest_date','image_url')
			) c`},
		{"available quantity function", `select to_regprocedure('market.buyer_available_listing_quantity(uuid)') is not null`},
		{"market table RLS enabled", `select relrowsecurity from pg_class where oid='market.market_listings'::regclass`},
		{"seller own RLS policy", `select exists(select 1 from pg_policies where schemaname='market' and tablename='market_listings' and policyname='seller_read_own_listings') or exists(select 1 from pg_policies where schemaname='market' and tablename='market_listings' and policyname='seller_read_published_listings')`},
		{"market table select grant", `select has_table_privilege(current_user,'market.market_listings','select')`},
		{"market table insert grant", `select has_table_privilege(current_user,'market.market_listings','insert')`},
		{"market available quantity execute grant", `select has_function_privilege(current_user,'market.buyer_available_listing_quantity(uuid)','execute')`},
		{"market listing policies", `select coalesce(string_agg(policyname, ',' order by policyname),'') from pg_policies where schemaname='market' and tablename='market_listings'`},
	}
	for _, item := range queries {
		var result any
		if err := pool.QueryRow(ctx, item.query).Scan(&result); err != nil {
			fmt.Printf("%s: query error: %v\n", item.name, err)
			continue
		}
		fmt.Printf("%s: %v\n", item.name, result)
	}

	var sellerID string
	err = pool.QueryRow(ctx, `
		select ur.user_id::text
		from identity.user_roles ur
		where ur.role_code='seller'
		limit 1`).Scan(&sellerID)
	if err != nil {
		fmt.Printf("seller principal probe: no seller principal available: %v\n", err)
		return
	}
	conn, err := pool.Acquire(ctx)
	if err != nil {
		fmt.Printf("seller principal probe acquisition error: %v\n", err)
		return
	}
	defer conn.Release()
	tx, err := conn.BeginTx(ctx, pgx.TxOptions{AccessMode: pgx.ReadOnly})
	if err != nil {
		fmt.Printf("seller principal probe begin error: %v\n", err)
		return
	}
	defer func() { _ = tx.Rollback(context.Background()) }()
	if _, err := tx.Exec(ctx, `select set_config('request.jwt.claim.sub',$1,true)`, sellerID); err != nil {
		fmt.Printf("seller principal probe principal error: %v\n", err)
		return
	}
	var availableCount int64
	err = tx.QueryRow(ctx, `
		select count(*)
		from market.market_listings listing
		cross join lateral (select market.buyer_available_listing_quantity(listing.id) available_qty) avail
		where listing.seller_id=$1::uuid`, sellerID).Scan(&availableCount)
	if err != nil {
		fmt.Printf("seller principal available quantity probe error: %T: %v\n", err, err)
	} else {
		fmt.Printf("seller principal available quantity probe: ok (%d rows)\n", availableCount)
	}
}
