package assist

import (
	"context"
	"errors"
	"fmt"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"

	"github.com/falola13/amorae/apps/api/internal/platform/database"
)

type PostgresAllowance struct{ db *database.DB }

func NewPostgresAllowance(db *database.DB) *PostgresAllowance { return &PostgresAllowance{db: db} }

// Take counts per person, not per couple like the other allowances: running
// out because of lines you didn't write would say your partner is planning
// something. One statement, so two at once can't both take the last one.
func (a *PostgresAllowance) Take(ctx context.Context, coupleID, userID uuid.UUID, kind string, day time.Time, limit int) (bool, error) {
	var uses int
	err := a.db.Q(ctx).QueryRow(ctx, `
		INSERT INTO ai_usage (couple_id, kind, day, uses) VALUES ($1, $2, $3, 1)
		ON CONFLICT (couple_id, kind, day) DO UPDATE SET uses = ai_usage.uses + 1
		WHERE ai_usage.uses < $4
		RETURNING uses
	`, coupleID, kind+":"+userID.String(), day, limit).Scan(&uses)
	if errors.Is(err, pgx.ErrNoRows) {
		return false, nil
	}
	if err != nil {
		return false, fmt.Errorf("counting a use of the helper: %w", err)
	}
	return true, nil
}

type PostgresConsents struct{ db *database.DB }

func NewPostgresConsents(db *database.DB) *PostgresConsents { return &PostgresConsents{db: db} }

func (c *PostgresConsents) Agreed(ctx context.Context, userID uuid.UUID) (string, error) {
	var version string
	err := c.db.Q(ctx).QueryRow(ctx, `SELECT version FROM ai_consents WHERE user_id = $1`, userID).Scan(&version)
	if err != nil && !errors.Is(err, pgx.ErrNoRows) {
		return "", fmt.Errorf("reading an AI consent: %w", err)
	}
	return version, nil
}

func (c *PostgresConsents) Agree(ctx context.Context, userID uuid.UUID, notice string, at time.Time) error {
	_, err := c.db.Q(ctx).Exec(ctx, `
		INSERT INTO ai_consents (user_id, version, agreed_at) VALUES ($1, $2, $3)
		ON CONFLICT (user_id) DO UPDATE SET version = EXCLUDED.version, agreed_at = EXCLUDED.agreed_at
	`, userID, notice, at)
	if err != nil {
		return fmt.Errorf("keeping an AI consent: %w", err)
	}
	return nil
}

func (c *PostgresConsents) Withdraw(ctx context.Context, userID uuid.UUID) error {
	if _, err := c.db.Q(ctx).Exec(ctx, `DELETE FROM ai_consents WHERE user_id = $1`, userID); err != nil {
		return fmt.Errorf("withdrawing an AI consent: %w", err)
	}
	return nil
}

type PostgresSharedConsents struct{ db *database.DB }

func NewPostgresSharedConsents(db *database.DB) *PostgresSharedConsents {
	return &PostgresSharedConsents{db: db}
}

func (c *PostgresSharedConsents) Agreed(ctx context.Context, coupleID uuid.UUID) (map[uuid.UUID]string, error) {
	rows, err := c.db.Q(ctx).Query(ctx, `
		SELECT m.user_id, COALESCE(a.version, '')
		FROM couple_members m
		LEFT JOIN ai_shared_consents a ON a.couple_id = m.couple_id AND a.user_id = m.user_id
		WHERE m.couple_id = $1
	`, coupleID)
	if err != nil {
		return nil, fmt.Errorf("reading a couple's AI consents: %w", err)
	}
	defer rows.Close()
	out := map[uuid.UUID]string{}
	for rows.Next() {
		var id uuid.UUID
		var version string
		if err := rows.Scan(&id, &version); err != nil {
			return nil, fmt.Errorf("reading a couple's AI consents: %w", err)
		}
		out[id] = version
	}
	if err := rows.Err(); err != nil {
		return nil, fmt.Errorf("reading a couple's AI consents: %w", err)
	}
	return out, nil
}

func (c *PostgresSharedConsents) Agree(ctx context.Context, coupleID, userID uuid.UUID, notice string, at time.Time) error {
	_, err := c.db.Q(ctx).Exec(ctx, `
		INSERT INTO ai_shared_consents (couple_id, user_id, version, agreed_at) VALUES ($1, $2, $3, $4)
		ON CONFLICT (couple_id, user_id) DO UPDATE SET version = EXCLUDED.version, agreed_at = EXCLUDED.agreed_at
	`, coupleID, userID, notice, at)
	if err != nil {
		return fmt.Errorf("keeping a shared AI consent: %w", err)
	}
	return nil
}

func (c *PostgresSharedConsents) Withdraw(ctx context.Context, coupleID, userID uuid.UUID) error {
	if _, err := c.db.Q(ctx).Exec(ctx, `DELETE FROM ai_shared_consents WHERE couple_id = $1 AND user_id = $2`, coupleID, userID); err != nil {
		return fmt.Errorf("withdrawing a shared AI consent: %w", err)
	}
	return nil
}

func (a *PostgresAllowance) Used(ctx context.Context, coupleID, userID uuid.UUID, kind string, day time.Time) (int, error) {
	var uses int
	err := a.db.Q(ctx).QueryRow(ctx, `SELECT uses FROM ai_usage WHERE couple_id=$1 AND kind=$2 AND day=$3`, coupleID, kind+":"+userID.String(), day).Scan(&uses)
	if errors.Is(err, pgx.ErrNoRows) {
		return 0, nil
	}
	if err != nil {
		return 0, fmt.Errorf("reading helper usage: %w", err)
	}
	return uses, nil
}
