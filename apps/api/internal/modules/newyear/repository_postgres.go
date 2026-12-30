package newyear

import (
	"context"
	"fmt"
	"time"

	"github.com/google/uuid"

	"github.com/falola13/amorae/apps/api/internal/platform/database"
)

type PostgresRepository struct {
	db *database.DB
}

func NewPostgresRepository(db *database.DB) *PostgresRepository {
	return &PostgresRepository{db: db}
}

// Timezone is the zone the couple's calendar runs in.
func (r *PostgresRepository) Timezone(ctx context.Context, coupleID uuid.UUID) (string, error) {
	var timezone string
	if err := r.db.Q(ctx).QueryRow(ctx, `SELECT timezone FROM couples WHERE id = $1`, coupleID).Scan(&timezone); err != nil {
		return "", fmt.Errorf("loading the couple: %w", err)
	}
	return timezone, nil
}

// Letters is every letter either of them has written, newest year first.
// Whether one may be read is the service's call, not this query's.
func (r *PostgresRepository) Letters(ctx context.Context, coupleID uuid.UUID) ([]Letter, error) {
	rows, err := r.db.Q(ctx).Query(ctx, `
		SELECT id, couple_id, author_id, opens_on, text, updated_at
		FROM new_year_letters
		WHERE couple_id = $1
		ORDER BY opens_on DESC, created_at
	`, coupleID)
	if err != nil {
		return nil, fmt.Errorf("loading letters: %w", err)
	}
	defer rows.Close()

	out := []Letter{}
	for rows.Next() {
		var l Letter
		if err := rows.Scan(&l.ID, &l.CoupleID, &l.AuthorID, &l.OpensOn, &l.Text, &l.UpdatedAt); err != nil {
			return nil, fmt.Errorf("scanning a letter: %w", err)
		}
		out = append(out, l)
	}
	if err := rows.Err(); err != nil {
		return nil, fmt.Errorf("loading letters: %w", err)
	}
	return out, nil
}

// Keep writes this person's letter for that new year, or replaces it.
func (r *PostgresRepository) Keep(ctx context.Context, l Letter, at time.Time) (Letter, error) {
	id, err := uuid.NewV7()
	if err != nil {
		return Letter{}, fmt.Errorf("generating letter id: %w", err)
	}
	if err := r.db.Q(ctx).QueryRow(ctx, `
		INSERT INTO new_year_letters (id, couple_id, author_id, opens_on, text, created_at, updated_at)
		VALUES ($1, $2, $3, $4, $5, $6, $6)
		ON CONFLICT (couple_id, author_id, opens_on)
		DO UPDATE SET text = EXCLUDED.text, updated_at = EXCLUDED.updated_at
		RETURNING id, updated_at
	`, id, l.CoupleID, l.AuthorID, l.OpensOn, l.Text, at).Scan(&l.ID, &l.UpdatedAt); err != nil {
		return Letter{}, fmt.Errorf("keeping a letter: %w", err)
	}
	return l, nil
}
