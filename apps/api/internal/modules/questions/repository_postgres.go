package questions

import (
	"context"
	"errors"
	"fmt"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"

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
	var zone string
	err := r.db.Q(ctx).QueryRow(ctx, `SELECT timezone FROM couples WHERE id = $1`, coupleID).Scan(&zone)
	if err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return "", fmt.Errorf("couple not found: %w", err)
		}
		return "", fmt.Errorf("loading the couple's timezone: %w", err)
	}
	return zone, nil
}

const answerColumns = `id, couple_id, author_id, asked_on, question, text, updated_at, guess, verdict, verdict_note`

func scanAnswers(rows pgx.Rows) ([]Answer, error) {
	defer rows.Close()
	out := []Answer{}
	for rows.Next() {
		var a Answer
		// A guess is optional and a verdict rarer still, so all three are
		// nullable; the domain carries them as plain empty strings.
		var guess, verdict, note *string
		if err := rows.Scan(
			&a.ID, &a.CoupleID, &a.AuthorID, &a.AskedOn, &a.Question, &a.Text, &a.UpdatedAt,
			&guess, &verdict, &note,
		); err != nil {
			return nil, fmt.Errorf("scanning an answer: %w", err)
		}
		a.Guess, a.Verdict, a.VerdictNote = deref(guess), deref(verdict), deref(note)
		out = append(out, a)
	}
	if err := rows.Err(); err != nil {
		return nil, fmt.Errorf("reading answers: %w", err)
	}
	return out, nil
}

// AnswersOn is both partners' answers for one day, at most one each.
func (r *PostgresRepository) AnswersOn(ctx context.Context, coupleID uuid.UUID, day time.Time) ([]Answer, error) {
	rows, err := r.db.Q(ctx).Query(ctx, `
		SELECT `+answerColumns+`
		FROM daily_answers
		WHERE couple_id = $1 AND asked_on = $2
	`, coupleID, day)
	if err != nil {
		return nil, fmt.Errorf("reading today's answers: %w", err)
	}
	return scanAnswers(rows)
}

func deref(s *string) string {
	if s == nil {
		return ""
	}
	return *s
}

// Keep writes this person's answer for the day, or rewrites its text. The
// question stays as it was first asked, and created_at does not move, so a
// rewrite is never announced twice.
//
// A nil guess leaves whatever was guessed alone, so rewriting an answer after
// the two have opened cannot quietly rewrite the guess with it. The service
// decides when a guess may be set at all; this only makes "say nothing about
// it" expressible.
func (r *PostgresRepository) Keep(ctx context.Context, a Answer, guess *string, at time.Time) (Answer, error) {
	id, err := uuid.NewV7()
	if err != nil {
		return Answer{}, fmt.Errorf("making an answer id: %w", err)
	}
	var kept *string
	if err := r.db.Q(ctx).QueryRow(ctx, `
		INSERT INTO daily_answers (id, couple_id, author_id, asked_on, question, text, guess, created_at, updated_at)
		VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $8)
		ON CONFLICT (couple_id, author_id, asked_on)
		DO UPDATE SET text = EXCLUDED.text,
		              guess = COALESCE(EXCLUDED.guess, daily_answers.guess),
		              updated_at = EXCLUDED.updated_at
		RETURNING id, updated_at, guess
	`, id, a.CoupleID, a.AuthorID, a.AskedOn, a.Question, a.Text, guess, at).Scan(&a.ID, &a.UpdatedAt, &kept); err != nil {
		return Answer{}, fmt.Errorf("keeping an answer: %w", err)
	}
	a.Guess = deref(kept)
	return a, nil
}

// KeepVerdict writes how close one person's guess came. It only ever writes
// over an unread guess, so two people asking for a reading at the same moment
// settle on the first one rather than fighting over it.
func (r *PostgresRepository) KeepVerdict(ctx context.Context, answerID uuid.UUID, verdict, note string) error {
	if _, err := r.db.Q(ctx).Exec(ctx, `
		UPDATE daily_answers
		SET verdict = $2, verdict_note = $3
		WHERE id = $1 AND guess IS NOT NULL AND verdict IS NULL
	`, answerID, verdict, note); err != nil {
		return fmt.Errorf("keeping a verdict: %w", err)
	}
	return nil
}

// LastAsked is every question the couple has answered before `before`, each
// with the latest day it was answered on, in one query.
func (r *PostgresRepository) LastAsked(ctx context.Context, coupleID uuid.UUID, before time.Time) (map[string]time.Time, error) {
	rows, err := r.db.Q(ctx).Query(ctx, `
		SELECT question, max(asked_on)
		FROM daily_answers
		WHERE couple_id = $1 AND asked_on < $2
		GROUP BY question
	`, coupleID, before)
	if err != nil {
		return nil, fmt.Errorf("reading the questions already used: %w", err)
	}
	defer rows.Close()
	out := map[string]time.Time{}
	for rows.Next() {
		var q string
		var at time.Time
		if err := rows.Scan(&q, &at); err != nil {
			return nil, fmt.Errorf("scanning a used question: %w", err)
		}
		out[q] = at
	}
	if err := rows.Err(); err != nil {
		return nil, fmt.Errorf("reading the questions already used: %w", err)
	}
	return out, nil
}

// Before is every answer on the newest `days` days that have one, earlier
// than `before`. Whether any of it may be read is the service's call.
func (r *PostgresRepository) Before(ctx context.Context, coupleID uuid.UUID, before time.Time, days int) ([]Answer, error) {
	rows, err := r.db.Q(ctx).Query(ctx, `
		WITH recent AS (
			SELECT DISTINCT asked_on FROM daily_answers
			WHERE couple_id = $1 AND asked_on < $2
			ORDER BY asked_on DESC
			LIMIT $3
		)
		SELECT `+answerColumns+`
		FROM daily_answers
		WHERE couple_id = $1 AND asked_on IN (SELECT asked_on FROM recent)
		ORDER BY asked_on DESC, created_at
	`, coupleID, before, days)
	if err != nil {
		return nil, fmt.Errorf("reading past answers: %w", err)
	}
	return scanAnswers(rows)
}
