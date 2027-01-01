package postgres

import (
	"context"
	"errors"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgconn"
	"github.com/paari1023/AgriTech/backend/internal/database"
	"github.com/paari1023/AgriTech/backend/internal/modules/identity/domain"
)

func (r *Repository) withNotificationTx(ctx context.Context, userID string, readOnly bool, fn func(pgx.Tx) error) error {
	opts := pgx.TxOptions{}
	if readOnly {
		opts.AccessMode = pgx.ReadOnly
	}
	tx, err := r.pool.BeginTx(ctx, opts)
	if err != nil {
		return err
	}
	defer func() { _ = tx.Rollback(context.Background()) }()
	if err := database.WithPrincipal(ctx, tx, userID); err != nil {
		return err
	}
	if err := fn(tx); err != nil {
		return err
	}
	return tx.Commit(ctx)
}

func (r *Repository) ListNotifications(ctx context.Context, userID string, filter domain.NotificationFilter) (domain.NotificationPage, error) {
	out := domain.NotificationPage{
		Items:  []domain.Notification{},
		Limit:  filter.Limit,
		Offset: filter.Offset,
	}
	startedAt := time.Now()
	err := r.withNotificationTx(ctx, userID, true, func(tx pgx.Tx) error {
		if err := tx.QueryRow(ctx, `
			SELECT COUNT(*)::int
			FROM identity.notifications
			WHERE user_id = $1::uuid AND COALESCE(read_status, false) = false
		`, userID).Scan(&out.UnreadCount); err != nil {
			return err
		}

		// When a category filter is requested we derive categories consistently in Go
		// because identity.notifications stores free-form notif_type keys.
		fetchLimit := filter.Limit
		fetchOffset := filter.Offset
		filterByCategory := filter.Category != "" && filter.Category != domain.NotificationCategoryAll
		if filterByCategory {
			fetchLimit = 500
			fetchOffset = 0
		}

		var rows pgx.Rows
		var err error
		switch filter.Status {
		case domain.NotificationStatusUnread:
			if !filterByCategory {
				if err := tx.QueryRow(ctx, `
					SELECT COUNT(*)::int
					FROM identity.notifications
					WHERE user_id = $1::uuid AND COALESCE(read_status, false) = false
				`, userID).Scan(&out.Total); err != nil {
					return err
				}
			}
			rows, err = tx.Query(ctx, `
				SELECT id::text, COALESCE(notif_type, 'general'), COALESCE(subject_ref, ''), message, sent_datetime, COALESCE(read_status, false)
				FROM identity.notifications
				WHERE user_id = $1::uuid AND COALESCE(read_status, false) = false
				ORDER BY sent_datetime DESC NULLS LAST, id DESC
				LIMIT $2 OFFSET $3
			`, userID, fetchLimit, fetchOffset)
		case domain.NotificationStatusRead:
			if !filterByCategory {
				if err := tx.QueryRow(ctx, `
					SELECT COUNT(*)::int
					FROM identity.notifications
					WHERE user_id = $1::uuid AND COALESCE(read_status, false) = true
				`, userID).Scan(&out.Total); err != nil {
					return err
				}
			}
			rows, err = tx.Query(ctx, `
				SELECT id::text, COALESCE(notif_type, 'general'), COALESCE(subject_ref, ''), message, sent_datetime, COALESCE(read_status, false)
				FROM identity.notifications
				WHERE user_id = $1::uuid AND COALESCE(read_status, false) = true
				ORDER BY sent_datetime DESC NULLS LAST, id DESC
				LIMIT $2 OFFSET $3
			`, userID, fetchLimit, fetchOffset)
		default:
			if !filterByCategory {
				if err := tx.QueryRow(ctx, `
					SELECT COUNT(*)::int
					FROM identity.notifications
					WHERE user_id = $1::uuid
				`, userID).Scan(&out.Total); err != nil {
					return err
				}
			}
			rows, err = tx.Query(ctx, `
				SELECT id::text, COALESCE(notif_type, 'general'), COALESCE(subject_ref, ''), message, sent_datetime, COALESCE(read_status, false)
				FROM identity.notifications
				WHERE user_id = $1::uuid
				ORDER BY sent_datetime DESC NULLS LAST, id DESC
				LIMIT $2 OFFSET $3
			`, userID, fetchLimit, fetchOffset)
		}
		if err != nil {
			return err
		}
		defer rows.Close()

		collected := []domain.Notification{}
		for rows.Next() {
			var n domain.Notification
			if err := rows.Scan(&n.ID, &n.Type, &n.SubjectRef, &n.Message, &n.SentAt, &n.ReadStatus); err != nil {
				return err
			}
			n.Category = domain.DeriveNotificationCategory(n.Type)
			n.Title = domain.DeriveNotificationTitle(n.Type)
			if filterByCategory && n.Category != filter.Category {
				continue
			}
			collected = append(collected, n)
		}
		if err := rows.Err(); err != nil {
			return err
		}

		if filterByCategory {
			out.Total = len(collected)
			start := filter.Offset
			if start > len(collected) {
				start = len(collected)
			}
			end := start + filter.Limit
			if end > len(collected) {
				end = len(collected)
			}
			out.Items = collected[start:end]
		} else {
			out.Items = collected
		}
		return nil
	})
	if err != nil {
		return out, r.mapNotificationDBError(ctx, "list_notifications", startedAt, err)
	}
	return out, nil
}

func (r *Repository) CountUnreadNotifications(ctx context.Context, userID string) (int, error) {
	var count int
	startedAt := time.Now()
	err := r.withNotificationTx(ctx, userID, true, func(tx pgx.Tx) error {
		return tx.QueryRow(ctx, `
			SELECT COUNT(*)::int
			FROM identity.notifications
			WHERE user_id = $1::uuid AND COALESCE(read_status, false) = false
		`, userID).Scan(&count)
	})
	if err != nil {
		return 0, r.mapNotificationDBError(ctx, "count_unread_notifications", startedAt, err)
	}
	return count, nil
}

func (r *Repository) MarkNotificationRead(ctx context.Context, userID, notificationID string) error {
	startedAt := time.Now()
	err := r.withNotificationTx(ctx, userID, false, func(tx pgx.Tx) error {
		tag, err := tx.Exec(ctx, `
			UPDATE identity.notifications
			SET read_status = true
			WHERE id = $1::uuid AND user_id = $2::uuid
		`, notificationID, userID)
		if err != nil {
			return err
		}
		if tag.RowsAffected() == 0 {
			return domain.ErrNotificationNotFound
		}
		return nil
	})
	if err != nil {
		if errors.Is(err, domain.ErrNotificationNotFound) {
			return err
		}
		return r.mapNotificationDBError(ctx, "mark_notification_read", startedAt, err)
	}
	return nil
}

func (r *Repository) MarkAllNotificationsRead(ctx context.Context, userID string) (int64, error) {
	var affected int64
	startedAt := time.Now()
	err := r.withNotificationTx(ctx, userID, false, func(tx pgx.Tx) error {
		tag, err := tx.Exec(ctx, `
			UPDATE identity.notifications
			SET read_status = true
			WHERE user_id = $1::uuid AND COALESCE(read_status, false) = false
		`, userID)
		if err != nil {
			return err
		}
		affected = tag.RowsAffected()
		return nil
	})
	if err != nil {
		return 0, r.mapNotificationDBError(ctx, "mark_all_notifications_read", startedAt, err)
	}
	return affected, nil
}

func (r *Repository) CreateNotification(ctx context.Context, input domain.CreateNotificationInput) error {
	startedAt := time.Now()
	err := r.withNotificationTx(ctx, input.UserID, false, func(tx pgx.Tx) error {
		_, err := tx.Exec(ctx, `
			INSERT INTO identity.notifications (user_id, notif_type, subject_ref, message, sent_datetime, read_status)
			VALUES ($1::uuid, $2, NULLIF($3, ''), $4, NOW(), false)
		`, input.UserID, input.Type, input.SubjectRef, input.Message)
		return err
	})
	if err != nil {
		return r.mapNotificationDBError(ctx, "create_notification", startedAt, err)
	}
	return nil
}

func (r *Repository) mapNotificationDBError(ctx context.Context, operation string, startedAt time.Time, err error) error {
	var pgErr *pgconn.PgError
	if errors.As(err, &pgErr) && pgErr.Code == "22P02" {
		return domain.ErrInvalidNotification
	}
	return r.mapDBError(ctx, operation, startedAt, err)
}
