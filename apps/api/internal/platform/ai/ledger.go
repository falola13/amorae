package ai

import (
	"context"
	"errors"
	"fmt"
	"time"

	"github.com/jackc/pgx/v5"

	"github.com/falola13/amorae/apps/api/internal/platform/database"
)

// Ledger keeps what each provider has been asked for. Nothing is sent without
// a reservation, and one that would pass a limit is refused, so the limits
// hold whatever the providers do past theirs.
type Ledger interface {
	// Reserve counts one request and sets its units aside. It is false when
	// that would pass a limit.
	Reserve(ctx context.Context, provider string, day time.Time, units float64, l Limits) (bool, error)
	// Settle replaces what was set aside with what was used.
	Settle(ctx context.Context, provider string, day time.Time, reserved float64, used Usage) error
}

type PostgresLedger struct{ db *database.DB }

func NewPostgresLedger(db *database.DB) *PostgresLedger { return &PostgresLedger{db: db} }

// Reserve is one statement, so two at once can't both take the last of it.
// The month is read beside it and can be a request or two behind.
func (l *PostgresLedger) Reserve(ctx context.Context, provider string, day time.Time, units float64, limit Limits) (bool, error) {
	if limit.DayUnits > 0 && units > limit.DayUnits {
		return false, nil
	}
	var requests int
	err := l.db.Q(ctx).QueryRow(ctx, `
		INSERT INTO ai_provider_usage AS u (provider, day, requests, units)
		SELECT $1, $2::date, 1, $3::float8
		WHERE $6::int = 0 OR (
			SELECT COALESCE(SUM(requests), 0) FROM ai_provider_usage
			WHERE provider = $1 AND day >= date_trunc('month', $2::date) AND day <= $2::date
		) < $6::int
		ON CONFLICT (provider, day) DO UPDATE
		SET requests = u.requests + 1, units = u.units + EXCLUDED.units
		WHERE ($4::int = 0 OR u.requests < $4::int)
		  AND ($5::float8 = 0 OR u.units + EXCLUDED.units <= $5::float8)
		RETURNING requests
	`, provider, day, units, limit.DayRequests, limit.DayUnits, limit.MonthRequests).Scan(&requests)
	if errors.Is(err, pgx.ErrNoRows) {
		return false, nil
	}
	if err != nil {
		return false, fmt.Errorf("reserving an AI request: %w", err)
	}
	return true, nil
}

func (l *PostgresLedger) Settle(ctx context.Context, provider string, day time.Time, reserved float64, used Usage) error {
	_, err := l.db.Q(ctx).Exec(ctx, `
		UPDATE ai_provider_usage
		SET units = GREATEST(units + $3::float8, 0), tokens_in = tokens_in + $4, tokens_out = tokens_out + $5
		WHERE provider = $1 AND day = $2::date
	`, provider, day, used.Units-reserved, used.TokensIn, used.TokensOut)
	if err != nil {
		return fmt.Errorf("settling an AI request: %w", err)
	}
	return nil
}
