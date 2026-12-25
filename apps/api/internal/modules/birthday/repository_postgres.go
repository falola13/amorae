package birthday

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

// Couple is the zone their calendar runs in and each current member with the
// birthday on their profile.
func (r *PostgresRepository) Couple(ctx context.Context, coupleID uuid.UUID) (string, []Person, error) {
	rows, err := r.db.Q(ctx).Query(ctx, `
		SELECT c.timezone, u.id, u.display_name, u.birth_month, u.birth_day, u.birth_year
		FROM couples c
		JOIN couple_members m ON m.couple_id = c.id AND m.ended_at IS NULL
		JOIN users u ON u.id = m.user_id
		WHERE c.id = $1
	`, coupleID)
	if err != nil {
		return "", nil, fmt.Errorf("loading the couple: %w", err)
	}
	defer rows.Close()

	var timezone string
	var people []Person
	for rows.Next() {
		var p Person
		if err := rows.Scan(&timezone, &p.ID, &p.DisplayName, &p.Month, &p.Day, &p.Year); err != nil {
			return "", nil, fmt.Errorf("scanning a partner: %w", err)
		}
		people = append(people, p)
	}
	if err := rows.Err(); err != nil {
		return "", nil, fmt.Errorf("loading the couple: %w", err)
	}
	return timezone, people, nil
}

// Letters is every birthday letter either of them has written, newest
// birthday first. Whether one may be read is the service's call.
func (r *PostgresRepository) Letters(ctx context.Context, coupleID uuid.UUID) ([]Letter, error) {
	rows, err := r.db.Q(ctx).Query(ctx, `
		SELECT id, couple_id, author_id, recipient_id, opens_on, text, updated_at
		FROM birthday_letters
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
		if err := rows.Scan(&l.ID, &l.CoupleID, &l.AuthorID, &l.RecipientID, &l.OpensOn, &l.Text, &l.UpdatedAt); err != nil {
			return nil, fmt.Errorf("scanning a letter: %w", err)
		}
		out = append(out, l)
	}
	if err := rows.Err(); err != nil {
		return nil, fmt.Errorf("loading letters: %w", err)
	}
	return out, nil
}

// Keep writes this person's letter for that birthday, or replaces it.
func (r *PostgresRepository) Keep(ctx context.Context, l Letter, at time.Time) (Letter, error) {
	id, err := uuid.NewV7()
	if err != nil {
		return Letter{}, fmt.Errorf("generating letter id: %w", err)
	}
	if err := r.db.Q(ctx).QueryRow(ctx, `
		INSERT INTO birthday_letters (id, couple_id, author_id, recipient_id, opens_on, text, created_at, updated_at)
		VALUES ($1, $2, $3, $4, $5, $6, $7, $7)
		ON CONFLICT (couple_id, author_id, opens_on)
		DO UPDATE SET recipient_id = EXCLUDED.recipient_id, text = EXCLUDED.text, updated_at = EXCLUDED.updated_at
		RETURNING id, updated_at
	`, id, l.CoupleID, l.AuthorID, l.RecipientID, l.OpensOn, l.Text, at).Scan(&l.ID, &l.UpdatedAt); err != nil {
		return Letter{}, fmt.Errorf("keeping a letter: %w", err)
	}
	return l, nil
}
