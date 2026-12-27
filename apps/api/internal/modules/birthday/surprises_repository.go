package birthday

import (
	"context"
	"errors"
	"fmt"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgconn"
)

const surpriseColumns = `id, couple_id, author_id, recipient_id, birthday, kind, opens_at, text, opened_at, updated_at`

func scanSurprise(row pgx.Row) (Surprise, error) {
	var s Surprise
	err := row.Scan(&s.ID, &s.CoupleID, &s.AuthorID, &s.RecipientID, &s.Birthday,
		&s.Kind, &s.OpensAt, &s.Text, &s.OpenedAt, &s.UpdatedAt)
	return s, err
}

// Surprises is everything planned for one person's birthday, sealed or not,
// in the order it opens. Who may read what is the service's call.
func (r *PostgresRepository) Surprises(ctx context.Context, coupleID, recipientID uuid.UUID, birthday time.Time) ([]Surprise, error) {
	return r.surprises(ctx, "birthday = $3", coupleID, recipientID, birthday)
}

// PastSurprises is the same for every birthday before a date.
func (r *PostgresRepository) PastSurprises(ctx context.Context, coupleID, recipientID uuid.UUID, before time.Time) ([]Surprise, error) {
	return r.surprises(ctx, "birthday < $3", coupleID, recipientID, before)
}

// surprises takes its last condition as SQL, always one of the constants above.
func (r *PostgresRepository) surprises(ctx context.Context, when string, coupleID, recipientID uuid.UUID, date time.Time) ([]Surprise, error) {
	rows, err := r.db.Q(ctx).Query(ctx, `
		SELECT `+surpriseColumns+`
		FROM birthday_surprises
		WHERE couple_id = $1 AND recipient_id = $2 AND `+when+`
		ORDER BY opens_at, created_at, id
	`, coupleID, recipientID, date)
	if err != nil {
		return nil, fmt.Errorf("loading surprises: %w", err)
	}
	defer rows.Close()

	out := []Surprise{}
	for rows.Next() {
		s, err := scanSurprise(rows)
		if err != nil {
			return nil, fmt.Errorf("scanning a surprise: %w", err)
		}
		out = append(out, s)
	}
	if err := rows.Err(); err != nil {
		return nil, fmt.Errorf("loading surprises: %w", err)
	}
	return out, nil
}

func (r *PostgresRepository) Surprise(ctx context.Context, coupleID, id uuid.UUID) (Surprise, error) {
	s, err := scanSurprise(r.db.Q(ctx).QueryRow(ctx, `
		SELECT `+surpriseColumns+` FROM birthday_surprises WHERE id = $1 AND couple_id = $2
	`, id, coupleID))
	if errors.Is(err, pgx.ErrNoRows) {
		return Surprise{}, ErrSurpriseNotFound
	}
	if err != nil {
		return Surprise{}, fmt.Errorf("loading a surprise: %w", err)
	}
	return s, nil
}

// noteTaken is the one-note-a-morning index saying no.
func noteTaken(err error) bool {
	var pgErr *pgconn.PgError
	return errors.As(err, &pgErr) && pgErr.Code == "23505" && pgErr.ConstraintName == "birthday_surprises_note_idx"
}

func (r *PostgresRepository) AddSurprise(ctx context.Context, s Surprise, at time.Time) (Surprise, error) {
	id, err := uuid.NewV7()
	if err != nil {
		return Surprise{}, fmt.Errorf("generating surprise id: %w", err)
	}
	out, err := scanSurprise(r.db.Q(ctx).QueryRow(ctx, `
		INSERT INTO birthday_surprises
			(id, couple_id, author_id, recipient_id, birthday, kind, opens_at, text, created_at, updated_at)
		VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $9)
		RETURNING `+surpriseColumns,
		id, s.CoupleID, s.AuthorID, s.RecipientID, s.Birthday, s.Kind, s.OpensAt, s.Text, at))
	if noteTaken(err) {
		return Surprise{}, ErrDateTaken
	}
	if err != nil {
		return Surprise{}, fmt.Errorf("adding a surprise: %w", err)
	}
	return out, nil
}

// ChangeSurprise writes a new text and moment, only while still sealed.
func (r *PostgresRepository) ChangeSurprise(ctx context.Context, s Surprise, at time.Time) (Surprise, error) {
	out, err := scanSurprise(r.db.Q(ctx).QueryRow(ctx, `
		UPDATE birthday_surprises SET text = $2, opens_at = $3, updated_at = $4
		WHERE id = $1 AND opens_at > $4
		RETURNING `+surpriseColumns,
		s.ID, s.Text, s.OpensAt, at))
	switch {
	case errors.Is(err, pgx.ErrNoRows):
		return Surprise{}, ErrAlreadyOpen
	case noteTaken(err):
		return Surprise{}, ErrDateTaken
	case err != nil:
		return Surprise{}, fmt.Errorf("changing a surprise: %w", err)
	}
	return out, nil
}

func (r *PostgresRepository) RemoveSurprise(ctx context.Context, id uuid.UUID, at time.Time) error {
	tag, err := r.db.Q(ctx).Exec(ctx, `DELETE FROM birthday_surprises WHERE id = $1 AND opens_at > $2`, id, at)
	if err != nil {
		return fmt.Errorf("removing a surprise: %w", err)
	}
	if tag.RowsAffected() == 0 {
		return ErrAlreadyOpen
	}
	return nil
}

// OpenSurprise records the first reading; later ones change nothing.
func (r *PostgresRepository) OpenSurprise(ctx context.Context, id uuid.UUID, at time.Time) (Surprise, error) {
	s, err := scanSurprise(r.db.Q(ctx).QueryRow(ctx, `
		UPDATE birthday_surprises SET opened_at = COALESCE(opened_at, $2)
		WHERE id = $1 AND opens_at <= $2
		RETURNING `+surpriseColumns, id, at))
	if errors.Is(err, pgx.ErrNoRows) {
		return Surprise{}, ErrSurpriseNotFound
	}
	if err != nil {
		return Surprise{}, fmt.Errorf("opening a surprise: %w", err)
	}
	return s, nil
}
