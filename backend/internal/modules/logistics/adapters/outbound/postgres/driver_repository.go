package postgres

import (
	"context"
	"errors"
	"fmt"
	"path"
	"strings"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgconn"
	"github.com/paari1023/AgriTech/backend/internal/database"
	"github.com/paari1023/AgriTech/backend/internal/modules/logistics/domain"
)

type DriverRepository struct {
	pool *database.Pool
}

func NewDriverRepository(pool *database.Pool) *DriverRepository {
	return &DriverRepository{pool: pool}
}

func (r *DriverRepository) withTx(ctx context.Context, driverID string, fn func(pgx.Tx) error) error {
	tx, err := r.pool.Begin(ctx)
	if err != nil {
		return err
	}
	defer func() { _ = tx.Rollback(ctx) }()
	if err := database.WithPrincipal(ctx, tx, driverID); err != nil {
		return err
	}
	if err := fn(tx); err != nil {
		return mapPGError(err)
	}
	return mapPGError(tx.Commit(ctx))
}

func mapPGError(err error) error {
	if err == nil {
		return nil
	}
	if errors.Is(err, pgx.ErrNoRows) {
		return domain.ErrNotFound
	}
	var pgErr *pgconn.PgError
	if errors.As(err, &pgErr) {
		switch pgErr.Code {
		case "42P01", "42703", "42883":
			return domain.ErrBackendUnavailable
		case "42501":
			if strings.Contains(strings.ToLower(pgErr.Message), "permission denied") {
				return domain.ErrBackendUnavailable
			}
			return domain.ErrForbidden
		case "P0002":
			return domain.ErrNotFound
		case "AG101":
			return domain.ErrOfferUnavailable
		case "AG102":
			return domain.ErrInvalidStatusTransition
		case "22P02", "22023", "23514":
			return domain.ErrInvalidInput
		}
	}
	return err
}

func (r *DriverRepository) GetOverview(ctx context.Context, driverID string) (domain.DriverWorkspaceOverview, error) {
	var out domain.DriverWorkspaceOverview
	out.Currency = "LKR"
	out.RecentDeliveries = []domain.EarningsEntry{}

	err := r.withTx(ctx, driverID, func(tx pgx.Tx) error {
		profile, err := r.loadProfileTx(ctx, tx, driverID)
		if err != nil {
			return err
		}
		out.Driver = profile

		routes, err := r.loadRoutesTx(ctx, tx, driverID)
		if err != nil {
			return err
		}
		out.RouteCount = len(routes)
		activeCode := ""
		for i := range routes {
			if routes[i].Status == "in_transit" || routes[i].Status == "scheduled" {
				routeCopy := routes[i]
				out.ActiveRoute = &routeCopy
				if routeCopy.ActiveStop != nil {
					activeCode = routeCopy.ActiveStop.ShipmentCode
				} else {
					activeCode = routeCopy.BatchCode
				}
				break
			}
		}
		out.Eligibility = domain.EvaluateDriverEligibility(profile, activeCode, time.Now())

		err = tx.QueryRow(ctx, `
			SELECT
				(SELECT COUNT(*)
				 FROM logistics.deliveries d
				 WHERE d.driver_id IS NULL
				   AND d.delivery_status = 'requested'
				   AND (d.offer_expires_at IS NULL OR d.offer_expires_at > now())
				   AND NOT EXISTS (
				     SELECT 1 FROM logistics.driver_job_declines dec
				     WHERE dec.delivery_id = d.id AND dec.driver_id = $1::uuid
				   )),
				(SELECT COUNT(*)
				 FROM identity.notifications
				 WHERE user_id = $1::uuid AND COALESCE(read_status, false) = false)
		`, driverID).Scan(&out.AvailableOffersCount, &out.UnreadNotifications)
		if err != nil {
			return err
		}

		earnings, err := r.loadEarningsTx(ctx, tx, driverID, "", "")
		if err != nil {
			return err
		}
		out.Currency = earnings.Currency
		out.TodayEarnings = earnings.TodayEarnings
		out.PendingEarnings = earnings.PendingVerification
		if len(earnings.Entries) > 8 {
			out.RecentDeliveries = earnings.Entries[:8]
		} else {
			out.RecentDeliveries = earnings.Entries
		}
		return nil
	})
	return out, err
}

func (r *DriverRepository) ListRoutes(ctx context.Context, driverID string) ([]domain.BatchRoute, error) {
	var routes []domain.BatchRoute
	err := r.withTx(ctx, driverID, func(tx pgx.Tx) error {
		var err error
		routes, err = r.loadRoutesTx(ctx, tx, driverID)
		return err
	})
	return routes, err
}

func (r *DriverRepository) loadRoutesTx(ctx context.Context, tx pgx.Tx, driverID string) ([]domain.BatchRoute, error) {
	rows, err := tx.Query(ctx, `
		SELECT
			r.id::text,
			COALESCE(NULLIF(r.batch_code, ''), 'BATCH ' || UPPER(LEFT(r.id::text, 6))),
			COALESCE(NULLIF(r.title, ''), 'Assigned Transport Route'),
			COALESCE(r.route_status, 'scheduled'),
			COALESCE(r.total_distance, 0)::double precision,
			COALESCE(EXTRACT(EPOCH FROM r.estimated_duration) / 60.0, 0)::int
		FROM logistics.optimized_routes r
		WHERE r.driver_id = $1::uuid
		   OR EXISTS (
		     SELECT 1
		     FROM logistics.route_deliveries rd
		     JOIN logistics.deliveries d ON d.id = rd.delivery_id
		     WHERE rd.route_id = r.id AND d.driver_id = $1::uuid
		   )
		ORDER BY
			CASE r.route_status WHEN 'in_transit' THEN 0 WHEN 'scheduled' THEN 1 ELSE 2 END,
			r.id
	`, driverID)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	routes := []domain.BatchRoute{}
	routeIndex := map[string]int{}
	for rows.Next() {
		var rt domain.BatchRoute
		if err := rows.Scan(&rt.ID, &rt.BatchCode, &rt.Title, &rt.Status, &rt.TotalDistanceKm, &rt.EstimatedMinutes); err != nil {
			return nil, err
		}
		rt.Stops = []domain.RouteStop{}
		routeIndex[rt.ID] = len(routes)
		routes = append(routes, rt)
	}
	if err := rows.Err(); err != nil {
		return nil, err
	}

	stopRows, err := tx.Query(ctx, `
		SELECT
			rd.route_id::text,
			d.id::text,
			COALESCE(NULLIF(d.shipment_code, ''), '#SHP-' || UPPER(LEFT(d.id::text, 4))),
			rd.stop_order,
			COALESCE(NULLIF(d.pickup_label, ''), NULLIF(d.pickup_address, ''), 'Pickup Point'),
			COALESCE(NULLIF(d.drop_label, ''), NULLIF(d.drop_address, ''), 'Drop-off Point'),
			COALESCE(NULLIF(d.produce_summary, ''), 'Agricultural Produce'),
			COALESCE(d.cargo_qty, 0)::double precision,
			d.crate_count,
			COALESCE(d.delivery_status, 'assigned'),
			extensions.ST_Y(d.pickup_location::extensions.geometry),
			extensions.ST_X(d.pickup_location::extensions.geometry),
			extensions.ST_Y(d.drop_location::extensions.geometry),
			extensions.ST_X(d.drop_location::extensions.geometry),
			d.estimated_arrival_time,
			d.pickup_time,
			d.arrival_time,
			d.handover_time
		FROM logistics.route_deliveries rd
		JOIN logistics.deliveries d ON d.id = rd.delivery_id
		WHERE d.driver_id = $1::uuid
		ORDER BY rd.route_id, rd.stop_order ASC
	`, driverID)
	if err != nil {
		return nil, err
	}
	defer stopRows.Close()

	assignedInRoute := map[string]bool{}
	for stopRows.Next() {
		var routeID string
		var stop domain.RouteStop
		var pLat, pLng, dLat, dLng *float64
		if err := stopRows.Scan(
			&routeID,
			&stop.DeliveryID,
			&stop.ShipmentCode,
			&stop.StopOrder,
			&stop.PickupLabel,
			&stop.DropLabel,
			&stop.ProduceSummary,
			&stop.CargoQty,
			&stop.CrateCount,
			&stop.Status,
			&pLat, &pLng, &dLat, &dLng,
			&stop.EstimatedArrivalTime,
			&stop.PickupTime,
			&stop.ArrivalTime,
			&stop.HandoverTime,
		); err != nil {
			return nil, err
		}
		stop.LocationLabel = stop.DropLabel
		if stop.StopOrder == 1 && stop.PickupLabel != "" {
			stop.LocationLabel = stop.PickupLabel
		}
		if pLat != nil && pLng != nil {
			stop.PickupPoint = &domain.GeoPoint{Lat: *pLat, Lng: *pLng}
		}
		if dLat != nil && dLng != nil {
			stop.DropPoint = &domain.GeoPoint{Lat: *dLat, Lng: *dLng}
		}
		assignedInRoute[stop.DeliveryID] = true
		if idx, ok := routeIndex[routeID]; ok {
			routes[idx].Stops = append(routes[idx].Stops, stop)
		}
	}
	if err := stopRows.Err(); err != nil {
		return nil, err
	}

	// Include standalone assigned/in-transit deliveries not linked to an optimized_routes batch
	standaloneRows, err := tx.Query(ctx, `
		SELECT
			d.id::text,
			COALESCE(NULLIF(d.shipment_code, ''), '#SHP-' || UPPER(LEFT(d.id::text, 4))),
			COALESCE(NULLIF(d.pickup_label, ''), NULLIF(d.pickup_address, ''), 'Pickup Point'),
			COALESCE(NULLIF(d.drop_label, ''), NULLIF(d.drop_address, ''), 'Drop-off Point'),
			COALESCE(NULLIF(d.produce_summary, ''), 'Agricultural Produce'),
			COALESCE(d.cargo_qty, 0)::double precision,
			d.crate_count,
			COALESCE(d.delivery_status, 'assigned'),
			COALESCE(d.distance_km, 0)::double precision,
			extensions.ST_Y(d.pickup_location::extensions.geometry),
			extensions.ST_X(d.pickup_location::extensions.geometry),
			extensions.ST_Y(d.drop_location::extensions.geometry),
			extensions.ST_X(d.drop_location::extensions.geometry),
			d.estimated_arrival_time,
			d.pickup_time,
			d.arrival_time,
			d.handover_time
		FROM logistics.deliveries d
		WHERE d.driver_id = $1::uuid
		  AND d.delivery_status IN ('assigned', 'in_transit', 'arrived')
		ORDER BY COALESCE(d.assigned_date, d.requested_date) DESC
	`, driverID)
	if err != nil {
		return nil, err
	}
	defer standaloneRows.Close()

	for standaloneRows.Next() {
		var stop domain.RouteStop
		var dist float64
		var pLat, pLng, dLat, dLng *float64
		if err := standaloneRows.Scan(
			&stop.DeliveryID,
			&stop.ShipmentCode,
			&stop.PickupLabel,
			&stop.DropLabel,
			&stop.ProduceSummary,
			&stop.CargoQty,
			&stop.CrateCount,
			&stop.Status,
			&dist,
			&pLat, &pLng, &dLat, &dLng,
			&stop.EstimatedArrivalTime,
			&stop.PickupTime,
			&stop.ArrivalTime,
			&stop.HandoverTime,
		); err != nil {
			return nil, err
		}
		if assignedInRoute[stop.DeliveryID] {
			continue
		}
		stop.StopOrder = 1
		stop.LocationLabel = stop.DropLabel
		if pLat != nil && pLng != nil {
			stop.PickupPoint = &domain.GeoPoint{Lat: *pLat, Lng: *pLng}
		}
		if dLat != nil && dLng != nil {
			stop.DropPoint = &domain.GeoPoint{Lat: *dLat, Lng: *dLng}
		}
		routeStatus := "scheduled"
		if stop.Status == "in_transit" || stop.Status == "arrived" {
			routeStatus = "in_transit"
		}
		routes = append(routes, domain.BatchRoute{
			ID:              "delivery-" + stop.DeliveryID,
			BatchCode:       stop.ShipmentCode,
			Title:           fmt.Sprintf("%s to %s", stop.PickupLabel, stop.DropLabel),
			Status:          routeStatus,
			ProduceSummary:  stop.ProduceSummary,
			TotalCargoKg:    stop.CargoQty,
			TotalDistanceKm: dist,
			Stops:           []domain.RouteStop{stop},
		})
	}
	if err := standaloneRows.Err(); err != nil {
		return nil, err
	}

	// Collect all delivery IDs across routes to fetch latest GPS pings in 1 query (no N+1)
	allDeliveryIDs := make([]string, 0)
	for i := range routes {
		for j := range routes[i].Stops {
			allDeliveryIDs = append(allDeliveryIDs, routes[i].Stops[j].DeliveryID)
		}
	}
	type pingInfo struct {
		lat  float64
		lng  float64
		note string
		time time.Time
	}
	latestPingByDelivery := map[string]pingInfo{}
	if len(allDeliveryIDs) > 0 {
		pingRows, pingErr := tx.Query(ctx, `
			SELECT DISTINCT ON (tl.delivery_id)
				tl.delivery_id::text,
				extensions.ST_Y(tl.gps_position::extensions.geometry),
				extensions.ST_X(tl.gps_position::extensions.geometry),
				COALESCE(tl.status_note, ''),
				tl.log_time
			FROM logistics.tracking_logs tl
			WHERE tl.delivery_id = ANY($1::uuid[])
			  AND tl.gps_position IS NOT NULL
			ORDER BY tl.delivery_id, tl.log_time DESC
		`, allDeliveryIDs)
		if pingErr == nil {
			for pingRows.Next() {
				var delID string
				var lat, lng *float64
				var note string
				var logTime time.Time
				if scanErr := pingRows.Scan(&delID, &lat, &lng, &note, &logTime); scanErr == nil && lat != nil && lng != nil {
					latestPingByDelivery[delID] = pingInfo{lat: *lat, lng: *lng, note: note, time: logTime}
				}
			}
			pingRows.Close()
		}
	}

	// Enrich route summaries and attach latest GPS coordinate per route
	for i := range routes {
		rt := &routes[i]
		rt.StopCount = len(rt.Stops)
		produceSet := []string{}
		seenProduce := map[string]bool{}
		var totalKg float64
		var newestPing *pingInfo
		for j := range rt.Stops {
			st := &rt.Stops[j]
			totalKg += st.CargoQty
			if st.ProduceSummary != "" && !seenProduce[st.ProduceSummary] {
				seenProduce[st.ProduceSummary] = true
				produceSet = append(produceSet, st.ProduceSummary)
			}
			if st.Status == "completed" {
				rt.CompletedStops++
			} else if rt.ActiveStop == nil {
				stopCopy := *st
				rt.ActiveStop = &stopCopy
			} else if rt.NextStop == nil {
				stopCopy := *st
				rt.NextStop = &stopCopy
			}
			if p, ok := latestPingByDelivery[st.DeliveryID]; ok {
				if newestPing == nil || p.time.After(newestPing.time) {
					pCopy := p
					newestPing = &pCopy
				}
			}
		}
		if totalKg > 0 {
			rt.TotalCargoKg = totalKg
		}
		if len(produceSet) > 0 && rt.ProduceSummary == "" {
			rt.ProduceSummary = strings.Join(produceSet, " & ")
		}
		if newestPing != nil {
			rt.CurrentPosition = &domain.GeoPoint{Lat: newestPing.lat, Lng: newestPing.lng}
			rt.LastLocationLabel = newestPing.note
		}
	}

	return routes, nil
}

func (r *DriverRepository) ListJobs(ctx context.Context, driverID string) (domain.JobsOverview, error) {
	out := domain.JobsOverview{
		Available: []domain.DeliveryJob{},
		Active:    []domain.DeliveryJob{},
		Completed: []domain.DeliveryJob{},
	}

	err := r.withTx(ctx, driverID, func(tx pgx.Tx) error {
		rows, err := tx.Query(ctx, `
			SELECT
				d.id::text,
				COALESCE(NULLIF(d.shipment_code, ''), '#SHP-' || UPPER(LEFT(d.id::text, 4))),
				COALESCE(r.batch_code, ''),
				COALESCE(NULLIF(d.produce_summary, ''), 'Agricultural Produce'),
				COALESCE(d.cargo_qty, 0)::double precision,
				d.crate_count,
				COALESCE(NULLIF(d.pickup_label, ''), 'Pickup Point'),
				COALESCE(NULLIF(d.drop_label, ''), 'Drop-off Point'),
				COALESCE(d.distance_km, 0)::double precision,
				COALESCE(d.offered_fee, 0)::double precision,
				COALESCE(NULLIF(d.currency, ''), 'LKR'),
				COALESCE(d.delivery_status, 'requested'),
				d.driver_id::text,
				COALESCE(d.scheduled_pickup_at, d.pickup_time),
				d.offer_expires_at,
				d.requested_date,
				d.assigned_date,
				d.handover_time,
				extensions.ST_Y(d.pickup_location::extensions.geometry),
				extensions.ST_X(d.pickup_location::extensions.geometry),
				extensions.ST_Y(d.drop_location::extensions.geometry),
				extensions.ST_X(d.drop_location::extensions.geometry)
			FROM logistics.deliveries d
			LEFT JOIN logistics.route_deliveries rd ON rd.delivery_id = d.id
			LEFT JOIN logistics.optimized_routes r ON r.id = rd.route_id
			WHERE (
			    d.driver_id = $1::uuid
			  ) OR (
			    d.driver_id IS NULL
			    AND d.delivery_status = 'requested'
			    AND (d.offer_expires_at IS NULL OR d.offer_expires_at > now())
			    AND NOT EXISTS (
			      SELECT 1 FROM logistics.driver_job_declines dec
			      WHERE dec.delivery_id = d.id AND dec.driver_id = $1::uuid
			    )
			  )
			ORDER BY COALESCE(d.scheduled_pickup_at, d.assigned_date, d.requested_date) DESC
		`, driverID)
		if err != nil {
			return err
		}
		defer rows.Close()

		for rows.Next() {
			var job domain.DeliveryJob
			var assignedDriver *string
			var pLat, pLng, dLat, dLng *float64
			if err := rows.Scan(
				&job.ID, &job.ShipmentCode, &job.BatchCode, &job.ProduceSummary,
				&job.CargoQty, &job.CrateCount, &job.PickupLabel, &job.DropLabel,
				&job.DistanceKm, &job.OfferedFee, &job.Currency, &job.Status,
				&assignedDriver, &job.ScheduledPickupAt, &job.OfferExpiresAt,
				&job.RequestedDate, &job.AssignedDate, &job.CompletedAt,
				&pLat, &pLng, &dLat, &dLng,
			); err != nil {
				return err
			}
			if pLat != nil && pLng != nil {
				job.PickupPoint = &domain.GeoPoint{Lat: *pLat, Lng: *pLng}
			}
			if dLat != nil && dLng != nil {
				job.DropPoint = &domain.GeoPoint{Lat: *dLat, Lng: *dLng}
			}

			switch {
			case assignedDriver == nil && job.Status == "requested":
				out.Available = append(out.Available, job)
			case job.Status == "completed":
				out.Completed = append(out.Completed, job)
			default:
				out.Active = append(out.Active, job)
			}
		}
		if err := rows.Err(); err != nil {
			return err
		}

		out.Counts = domain.JobCounts{
			Available: len(out.Available),
			Active:    len(out.Active),
			Completed: len(out.Completed),
		}
		profile, profErr := r.loadProfileTx(ctx, tx, driverID)
		if profErr == nil {
			activeCode := ""
			if len(out.Active) > 0 {
				activeCode = out.Active[0].ShipmentCode
			}
			out.Eligibility = domain.EvaluateDriverEligibility(profile, activeCode, time.Now())
		}
		return nil
	})
	return out, err
}

func (r *DriverRepository) AcceptOffer(ctx context.Context, driverID, deliveryID string) error {
	return r.withTx(ctx, driverID, func(tx pgx.Tx) error {
		// Serialize concurrent accept attempts by the same driver (INT-01)
		if _, err := tx.Exec(ctx, `SELECT pg_advisory_xact_lock(hashtext($1))`, driverID); err != nil {
			return err
		}
		profile, err := r.loadProfileTx(ctx, tx, driverID)
		if err != nil {
			return err
		}
		var activeCode string
		activeErr := tx.QueryRow(ctx, `
			SELECT COALESCE(NULLIF(shipment_code, ''), '#SHP-' || UPPER(LEFT(id::text, 4)))
			FROM logistics.deliveries
			WHERE driver_id = $1::uuid
			  AND delivery_status IN ('assigned', 'in_transit', 'arrived')
			LIMIT 1
		`, driverID).Scan(&activeCode)
		if activeErr != nil && !errors.Is(activeErr, pgx.ErrNoRows) {
			return activeErr
		}
		elig := domain.EvaluateDriverEligibility(profile, activeCode, time.Now())
		if !elig.Eligible {
			switch elig.PrimaryBlocker {
			case "profile_incomplete", "verification_pending", "verification_rejected", "driver_access_disabled":
				return domain.ErrDriverNotVerified
			case "licence_expired":
				return domain.ErrDriverLicenceExpired
			case "off_duty":
				return domain.ErrDriverUnavailableForJobs
			case "active_delivery":
				return domain.ErrDriverHasActiveDelivery
			default:
				return domain.ErrForbidden
			}
		}
		var acceptedID string
		return tx.QueryRow(ctx, `SELECT logistics.accept_driver_offer($1::uuid)::text`, deliveryID).Scan(&acceptedID)
	})
}

func (r *DriverRepository) DeclineOffer(ctx context.Context, driverID, deliveryID, reason string) error {
	return r.withTx(ctx, driverID, func(tx pgx.Tx) error {
		var exists bool
		if err := tx.QueryRow(ctx, `
			SELECT EXISTS(
				SELECT 1 FROM logistics.deliveries
				WHERE id = $1::uuid AND driver_id IS NULL AND delivery_status = 'requested'
			)
		`, deliveryID).Scan(&exists); err != nil {
			return err
		}
		if !exists {
			return domain.ErrOfferUnavailable
		}
		_, err := tx.Exec(ctx, `
			INSERT INTO logistics.driver_job_declines (delivery_id, driver_id, reason)
			VALUES ($1::uuid, $2::uuid, NULLIF($3, ''))
			ON CONFLICT (delivery_id, driver_id) DO NOTHING
		`, deliveryID, driverID, reason)
		return err
	})
}

func (r *DriverRepository) UpdateDeliveryStatus(ctx context.Context, driverID, deliveryID string, input domain.UpdateStatusInput) (string, error) {
	var updated string
	err := r.withTx(ctx, driverID, func(tx pgx.Tx) error {
		return tx.QueryRow(ctx,
			`SELECT logistics.update_driver_delivery_status($1::uuid, $2::text, $3::numeric, NULLIF($4, ''))`,
			deliveryID, input.Status, input.ReceivedQty, input.Note,
		).Scan(&updated)
	})
	return updated, err
}

func (r *DriverRepository) GetTracking(ctx context.Context, driverID string) (domain.TrackingTelemetry, error) {
	var out domain.TrackingTelemetry
	err := r.withTx(ctx, driverID, func(tx pgx.Tx) error {
		var err error
		out, err = r.loadTrackingTx(ctx, tx, driverID)
		return err
	})
	return out, err
}

func (r *DriverRepository) loadTrackingTx(ctx context.Context, tx pgx.Tx, driverID string) (domain.TrackingTelemetry, error) {
	out := domain.TrackingTelemetry{
		AuthorizedRecipients: []string{"AgriTech Logistics Dispatch"},
	}

	profile, err := r.loadProfileTx(ctx, tx, driverID)
	if err != nil {
		return out, err
	}
	out.SharingEnabled = profile.LocationSharingEnabled
	out.OnDuty = profile.IsAvailable

	routes, err := r.loadRoutesTx(ctx, tx, driverID)
	if err != nil {
		return out, err
	}
	for i := range routes {
		if routes[i].Status == "in_transit" || routes[i].Status == "scheduled" {
			rtCopy := routes[i]
			out.ActiveRoute = &rtCopy
			if rtCopy.ActiveStop != nil {
				out.ActiveDeliveryID = rtCopy.ActiveStop.DeliveryID
				if rtCopy.ActiveStop.PickupLabel != "" {
					out.AuthorizedRecipients = append(out.AuthorizedRecipients, rtCopy.ActiveStop.PickupLabel)
				}
				if rtCopy.ActiveStop.DropLabel != "" {
					out.AuthorizedRecipients = append(out.AuthorizedRecipients, rtCopy.ActiveStop.DropLabel)
				}
			} else if len(rtCopy.Stops) > 0 {
				out.ActiveDeliveryID = rtCopy.Stops[0].DeliveryID
			}
			break
		}
	}

	switch {
	case out.SharingEnabled && out.OnDuty:
		out.StatusLabel = "Tracking Active · On Duty"
	case out.SharingEnabled:
		out.StatusLabel = "Location Enabled · Off Duty"
	case out.OnDuty:
		out.StatusLabel = "Sharing Paused · On Duty"
	default:
		out.StatusLabel = "Tracking Paused · Off Duty"
	}

	var lat, lng, acc, speed, heading *float64
	var battery *int
	var signal *string
	var logTime *time.Time
	if out.ActiveDeliveryID != "" {
		err = tx.QueryRow(ctx, `
			SELECT
				extensions.ST_Y(tl.gps_position::extensions.geometry),
				extensions.ST_X(tl.gps_position::extensions.geometry),
				tl.accuracy_meters::double precision,
				tl.speed_kmh::double precision,
				tl.heading_deg::double precision,
				tl.battery_percent,
				tl.signal_label,
				tl.log_time
			FROM logistics.tracking_logs tl
			JOIN logistics.deliveries d ON d.id = tl.delivery_id
			WHERE d.driver_id = $1::uuid
			  AND tl.delivery_id = $2::uuid
			  AND tl.gps_position IS NOT NULL
			ORDER BY tl.log_time DESC
			LIMIT 1
		`, driverID, out.ActiveDeliveryID).Scan(&lat, &lng, &acc, &speed, &heading, &battery, &signal, &logTime)
	} else {
		err = tx.QueryRow(ctx, `
			SELECT
				extensions.ST_Y(tl.gps_position::extensions.geometry),
				extensions.ST_X(tl.gps_position::extensions.geometry),
				tl.accuracy_meters::double precision,
				tl.speed_kmh::double precision,
				tl.heading_deg::double precision,
				tl.battery_percent,
				tl.signal_label,
				tl.log_time
			FROM logistics.tracking_logs tl
			JOIN logistics.deliveries d ON d.id = tl.delivery_id
			WHERE d.driver_id = $1::uuid
			  AND tl.gps_position IS NOT NULL
			ORDER BY tl.log_time DESC
			LIMIT 1
		`, driverID).Scan(&lat, &lng, &acc, &speed, &heading, &battery, &signal, &logTime)
	}
	if err == nil {
		if lat != nil && lng != nil {
			out.CurrentPosition = &domain.GeoPoint{Lat: *lat, Lng: *lng}
		}
		out.AccuracyMeters = acc
		out.SpeedKmh = speed
		out.HeadingDeg = heading
		out.BatteryPercent = battery
		if signal != nil {
			out.SignalLabel = *signal
		}
		out.LastUpdatedAt = logTime
	}

	return out, nil
}

func (r *DriverRepository) SetLocationSharing(ctx context.Context, driverID string, enabled bool) (bool, error) {
	err := r.withTx(ctx, driverID, func(tx pgx.Tx) error {
		_, err := tx.Exec(ctx, `
			INSERT INTO identity.driver_profiles (user_id)
			VALUES ($1::uuid)
			ON CONFLICT (user_id) DO NOTHING
		`, driverID)
		if err != nil {
			return err
		}
		_, err = tx.Exec(ctx, `
			UPDATE identity.driver_profiles
			SET location_sharing_enabled = $2, updated_at = now()
			WHERE user_id = $1::uuid
		`, driverID, enabled)
		return err
	})
	return enabled, err
}

func (r *DriverRepository) SetAvailability(ctx context.Context, driverID string, available bool) (bool, error) {
	err := r.withTx(ctx, driverID, func(tx pgx.Tx) error {
		if !available {
			var hasActiveDelivery bool
			if err := tx.QueryRow(ctx, `
				SELECT EXISTS(
					SELECT 1 FROM logistics.deliveries
					WHERE driver_id = $1::uuid
					  AND delivery_status IN ('assigned', 'in_transit', 'arrived')
				)
			`, driverID).Scan(&hasActiveDelivery); err != nil {
				return err
			}
			if hasActiveDelivery {
				return domain.ErrActiveDeliveryBlocksOffDuty
			}
		}
		_, err := tx.Exec(ctx, `
			INSERT INTO identity.driver_profiles (user_id)
			VALUES ($1::uuid)
			ON CONFLICT (user_id) DO NOTHING
		`, driverID)
		if err != nil {
			return err
		}
		_, err = tx.Exec(ctx, `
			UPDATE identity.driver_profiles
			SET is_available = $2, updated_at = now()
			WHERE user_id = $1::uuid
		`, driverID, available)
		return err
	})
	return available, err
}

func (r *DriverRepository) RecordTrackingPing(ctx context.Context, driverID string, input domain.TrackingPingInput) (domain.TrackingTelemetry, error) {
	var out domain.TrackingTelemetry
	err := r.withTx(ctx, driverID, func(tx pgx.Tx) error {
		deliveryID := input.DeliveryID
		var routeID *string
		if deliveryID == "" {
			err := tx.QueryRow(ctx, `
				SELECT d.id::text, rd.route_id::text
				FROM logistics.deliveries d
				LEFT JOIN logistics.route_deliveries rd ON rd.delivery_id = d.id
				WHERE d.driver_id = $1::uuid
				  AND d.delivery_status IN ('in_transit', 'arrived', 'assigned')
				ORDER BY
					CASE d.delivery_status WHEN 'in_transit' THEN 0 WHEN 'arrived' THEN 1 ELSE 2 END,
					COALESCE(d.assigned_date, d.requested_date) DESC
				LIMIT 1
			`, driverID).Scan(&deliveryID, &routeID)
			if err != nil {
				if errors.Is(err, pgx.ErrNoRows) {
					return domain.ErrNotFound
				}
				return err
			}
		} else {
			err := tx.QueryRow(ctx, `
				SELECT rd.route_id::text
				FROM logistics.deliveries d
				LEFT JOIN logistics.route_deliveries rd ON rd.delivery_id = d.id
				WHERE d.id = $1::uuid
				  AND d.driver_id = $2::uuid
				  AND d.delivery_status IN ('in_transit', 'arrived', 'assigned')
				LIMIT 1
			`, deliveryID, driverID).Scan(&routeID)
			if err != nil {
				return err
			}
		}

		_, err := tx.Exec(ctx, `
			INSERT INTO logistics.tracking_logs (
				delivery_id, route_id, log_time, gps_position, status_note,
				accuracy_meters, speed_kmh, heading_deg, battery_percent, signal_label
			)
			VALUES (
				$1::uuid,
				$2::uuid,
				now(),
				extensions.ST_SetSRID(extensions.ST_MakePoint($3, $4), 4326)::extensions.geography,
				NULLIF($5, ''),
				$6::numeric, $7::numeric, $8::numeric, $9, NULLIF($10, '')
			)
		`, deliveryID, routeID, input.Lng, input.Lat, input.StatusNote,
			input.AccuracyMeters, input.SpeedKmh, input.HeadingDeg, input.BatteryPercent, input.SignalLabel)
		if err != nil {
			return err
		}

		out, err = r.loadTrackingTx(ctx, tx, driverID)
		return err
	})
	return out, err
}

func (r *DriverRepository) ReportGPSIssue(ctx context.Context, driverID string, input domain.GPSIssueInput) (string, error) {
	var issueID string
	err := r.withTx(ctx, driverID, func(tx pgx.Tx) error {
		var deliveryID *string
		if input.DeliveryID != "" {
			deliveryID = &input.DeliveryID
		}
		var routeID *string
		if input.RouteID != "" && !strings.HasPrefix(input.RouteID, "delivery-") {
			routeID = &input.RouteID
		}
		return tx.QueryRow(ctx, `
			INSERT INTO logistics.gps_issue_reports (driver_id, delivery_id, route_id, issue_type, description)
			VALUES ($1::uuid, $2::uuid, $3::uuid, $4, $5)
			RETURNING id::text
		`, driverID, deliveryID, routeID, input.IssueType, input.Description).Scan(&issueID)
	})
	return issueID, err
}

func (r *DriverRepository) GetEarnings(ctx context.Context, driverID, query, statusFilter string) (domain.EarningsOverview, error) {
	var out domain.EarningsOverview
	err := r.withTx(ctx, driverID, func(tx pgx.Tx) error {
		var err error
		out, err = r.loadEarningsTx(ctx, tx, driverID, query, statusFilter)
		return err
	})
	return out, err
}

func (r *DriverRepository) loadEarningsTx(ctx context.Context, tx pgx.Tx, driverID, query, statusFilter string) (domain.EarningsOverview, error) {
	out := domain.EarningsOverview{
		Currency: "LKR",
		Entries:  []domain.EarningsEntry{},
	}

	rows, err := tx.Query(ctx, `
		SELECT
			COALESCE(t.id::text, d.id::text),
			d.id::text,
			COALESCE(NULLIF(d.shipment_code, ''), '#SHP-' || UPPER(LEFT(d.id::text, 4))),
			COALESCE(NULLIF(d.pickup_label, ''), NULLIF(d.pickup_address, ''), 'Pickup Point'),
			COALESCE(NULLIF(d.drop_label, ''), NULLIF(d.drop_address, ''), 'Drop-off Point'),
			COALESCE(d.handover_time, t.timestamp, d.assigned_date, d.requested_date),
			COALESCE(NULLIF(d.produce_summary, ''), 'Agricultural Produce'),
			COALESCE(d.cargo_qty, 0)::double precision,
			COALESCE(d.distance_km, 0)::double precision,
			COALESCE(d.delivery_status, 'assigned'),
			COALESCE(t.amount, d.offered_fee, 0)::double precision,
			COALESCE(NULLIF(t.currency, ''), NULLIF(d.currency, ''), 'LKR'),
			COALESCE(t.payment_method, ''),
			COALESCE(s.status, t.status, ''),
			s.settled_at
		FROM logistics.deliveries d
		LEFT JOIN payment.transactions t ON t.delivery_id = d.id AND t.payee_id = $1::uuid
		LEFT JOIN payment.settlements s ON s.transaction_id = t.id
		WHERE d.driver_id = $1::uuid
		ORDER BY COALESCE(d.handover_time, t.timestamp, d.assigned_date, d.requested_date) DESC
	`, driverID)
	if err != nil {
		return out, err
	}
	defer rows.Close()

	now := time.Now().UTC()
	lowerQuery := strings.ToLower(query)

	for rows.Next() {
		var entry domain.EarningsEntry
		var pickupLabel, dropLabel, deliveryStatus, payStatus string
		if err := rows.Scan(
			&entry.ID,
			&entry.DeliveryID,
			&entry.ShipmentCode,
			&pickupLabel,
			&dropLabel,
			&entry.Date,
			&entry.ProduceSummary,
			&entry.CargoQty,
			&entry.DistanceKm,
			&deliveryStatus,
			&entry.Amount,
			&entry.Currency,
			&entry.PaymentMethod,
			&payStatus,
			&entry.SettledAt,
		); err != nil {
			return out, err
		}
		entry.RouteLabel = domain.FormatRouteLabel(pickupLabel, dropLabel)

		// Derive authoritative ledger status from settlement/transaction/delivery state
		switch {
		case strings.EqualFold(payStatus, "settled") || strings.EqualFold(payStatus, "paid") || entry.SettledAt != nil:
			entry.Status = "paid_out"
		case deliveryStatus == "completed":
			entry.Status = "completed"
		default:
			entry.Status = "pending"
		}

		// Accumulate summary KPIs before search/status filtering
		switch entry.Status {
		case "paid_out", "completed":
			out.TotalEarnings += entry.Amount
			out.CompletedJobsCount++
			if entry.Date != nil && entry.Date.UTC().Year() == now.Year() && entry.Date.UTC().YearDay() == now.YearDay() {
				out.TodayEarnings += entry.Amount
			}
		case "pending":
			out.PendingVerification += entry.Amount
			out.ActiveJobsCount++
		}

		if entry.Status == "paid_out" && (out.LastPayoutDate == nil || (entry.SettledAt != nil && entry.SettledAt.After(*out.LastPayoutDate))) {
			out.LastPayoutAmount = entry.Amount
			if entry.SettledAt != nil {
				out.LastPayoutDate = entry.SettledAt
			} else {
				out.LastPayoutDate = entry.Date
			}
			out.LastPayoutMethod = entry.PaymentMethod
		}

		if statusFilter != "" && statusFilter != "all" && entry.Status != statusFilter {
			continue
		}
		if lowerQuery != "" {
			haystack := strings.ToLower(entry.ShipmentCode + " " + entry.RouteLabel + " " + entry.ProduceSummary)
			if !strings.Contains(haystack, lowerQuery) {
				continue
			}
		}
		out.Entries = append(out.Entries, entry)
	}
	if err := rows.Err(); err != nil {
		return out, err
	}
	return out, nil
}

func (r *DriverRepository) GetProfile(ctx context.Context, driverID string) (domain.DriverProfile, error) {
	var profile domain.DriverProfile
	err := r.withTx(ctx, driverID, func(tx pgx.Tx) error {
		var err error
		profile, err = r.loadProfileTx(ctx, tx, driverID)
		return err
	})
	return profile, err
}

func (r *DriverRepository) loadProfileTx(ctx context.Context, tx pgx.Tx, driverID string) (domain.DriverProfile, error) {
	var p domain.DriverProfile
	p.Documents = []domain.Document{}

	var licenceExpiry *time.Time
	err := tx.QueryRow(ctx, `
		SELECT
			pr.id::text,
			pr.display_name,
			COALESCE(pr.contact_no, ''),
			COALESCE(pr.email, ''),
			COALESCE(pr.district, ''),
			COALESCE(pr.city, ''),
			COALESCE(dp.licence_no, ''),
			COALESCE(dp.issuing_authority, ''),
			COALESCE(dp.vehicle_class, ''),
			dp.licence_expiry,
			COALESCE(dp.verification_status, 'pending'),
			dp.verified_at,
			COALESCE(dp.is_available, false),
			COALESCE(dp.location_sharing_enabled, false)
		FROM identity.profiles pr
		LEFT JOIN identity.driver_profiles dp ON dp.user_id = pr.id
		WHERE pr.id = $1::uuid
	`, driverID).Scan(
		&p.UserID, &p.Name, &p.Mobile, &p.Email, &p.District, &p.City,
		&p.LicenceNo, &p.IssuingAuthority, &p.VehicleClass, &licenceExpiry,
		&p.VerificationStatus, &p.VerifiedAt, &p.IsAvailable, &p.LocationSharingEnabled,
	)
	if err != nil {
		return p, err
	}
	if licenceExpiry != nil {
		formatted := licenceExpiry.Format("2006-01-02")
		p.LicenceExpiry = &formatted
	}

	docRows, err := tx.Query(ctx, `
		SELECT id::text, document_type, COALESCE(NULLIF(original_file_name, ''), storage_path), COALESCE(status, 'pending'), reviewed_at, COALESCE(review_note, '')
		FROM identity.verification_documents
		WHERE user_id = $1::uuid
		ORDER BY reviewed_at DESC NULLS LAST, id
	`, driverID)
	if err != nil {
		return p, err
	}
	defer docRows.Close()

	for docRows.Next() {
		var doc domain.Document
		var storagePath string
		if err := docRows.Scan(&doc.ID, &doc.DocumentType, &storagePath, &doc.Status, &doc.ReviewedAt, &doc.ReviewNote); err != nil {
			return p, err
		}
		doc.FileName = path.Base(storagePath)
		if doc.FileName == "." || doc.FileName == "/" {
			doc.FileName = doc.DocumentType
		}
		p.Documents = append(p.Documents, doc)
	}
	return p, docRows.Err()
}

func (r *DriverRepository) UpdateProfile(ctx context.Context, driverID string, input domain.ProfileUpdateInput) (domain.DriverProfile, error) {
	var profile domain.DriverProfile
	err := r.withTx(ctx, driverID, func(tx pgx.Tx) error {
		var existingExpiry *string
		var existingExpiryRaw *time.Time
		if err := tx.QueryRow(ctx, `
			SELECT licence_expiry
			FROM identity.driver_profiles
			WHERE user_id = $1::uuid
		`, driverID).Scan(&existingExpiryRaw); err != nil && !errors.Is(err, pgx.ErrNoRows) {
			return err
		}
		if existingExpiryRaw != nil {
			formatted := existingExpiryRaw.Format("2006-01-02")
			existingExpiry = &formatted
		}
		if err := domain.ValidateLicenceExpiryNotPast(input.LicenceExpiry, existingExpiry, time.Now()); err != nil {
			return err
		}

		_, err := tx.Exec(ctx, `
			UPDATE identity.profiles
			SET display_name = $2,
			    email = NULLIF($3, '')
			WHERE id = $1::uuid
		`, driverID, input.Name, input.Email)
		if err != nil {
			return err
		}

		_, err = tx.Exec(ctx, `
			INSERT INTO identity.driver_profiles (user_id)
			VALUES ($1::uuid)
			ON CONFLICT (user_id) DO NOTHING
		`, driverID)
		if err != nil {
			return err
		}

		_, err = tx.Exec(ctx, `
			UPDATE identity.driver_profiles
			SET licence_no = NULLIF($2, ''),
			    issuing_authority = NULLIF($3, ''),
			    vehicle_class = NULLIF($4, ''),
			    licence_expiry = $5::date,
			    updated_at = now()
			WHERE user_id = $1::uuid
		`, driverID, input.LicenceNo, input.IssuingAuthority, input.VehicleClass, input.LicenceExpiry)
		if err != nil {
			return err
		}

		profile, err = r.loadProfileTx(ctx, tx, driverID)
		return err
	})
	return profile, err
}

func (r *DriverRepository) ListNotifications(ctx context.Context, driverID string) ([]domain.Notification, error) {
	items := []domain.Notification{}
	err := r.withTx(ctx, driverID, func(tx pgx.Tx) error {
		rows, err := tx.Query(ctx, `
			SELECT id::text, COALESCE(notif_type, 'general'), COALESCE(subject_ref, ''), message, sent_datetime, COALESCE(read_status, false)
			FROM identity.notifications
			WHERE user_id = $1::uuid
			ORDER BY sent_datetime DESC NULLS LAST, id DESC
			LIMIT 25
		`, driverID)
		if err != nil {
			return err
		}
		defer rows.Close()
		for rows.Next() {
			var n domain.Notification
			if err := rows.Scan(&n.ID, &n.Type, &n.SubjectRef, &n.Message, &n.SentAt, &n.ReadStatus); err != nil {
				return err
			}
			items = append(items, n)
		}
		return rows.Err()
	})
	return items, err
}

func (r *DriverRepository) MarkNotificationRead(ctx context.Context, driverID, notificationID string) error {
	return r.withTx(ctx, driverID, func(tx pgx.Tx) error {
		tag, err := tx.Exec(ctx, `
			UPDATE identity.notifications
			SET read_status = true
			WHERE id = $1::uuid AND user_id = $2::uuid
		`, notificationID, driverID)
		if err != nil {
			return err
		}
		if tag.RowsAffected() == 0 {
			return domain.ErrNotFound
		}
		return nil
	})
}

// IsDriverAssignedToDelivery checks whether the given driver is assigned to the delivery
// under the restricted agritech_runtime role and RLS context.
func (r *DriverRepository) IsDriverAssignedToDelivery(ctx context.Context, driverUserID, deliveryID string) (bool, error) {
	if r == nil || r.pool == nil {
		return false, nil
	}
	var assigned bool
	err := r.withTx(ctx, driverUserID, func(tx pgx.Tx) error {
		return tx.QueryRow(ctx, `
			SELECT EXISTS (
				SELECT 1
				FROM logistics.deliveries
				WHERE id = $1::uuid AND driver_id = $2::uuid
			)
		`, deliveryID, driverUserID).Scan(&assigned)
	})
	if err != nil {
		return false, err
	}
	return assigned, nil
}
