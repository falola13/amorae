package themes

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
	var timezone string
	if err := r.db.Q(ctx).QueryRow(ctx, `SELECT timezone FROM couples WHERE id = $1`, coupleID).Scan(&timezone); err != nil {
		return "", fmt.Errorf("loading the couple: %w", err)
	}
	return timezone, nil
}

func (r *PostgresRepository) Themes(ctx context.Context, upTo int) ([]Theme, error) {
	rows, err := r.db.Q(ctx).Query(ctx, `
		SELECT id, year, title, scripture_ref, scripture_version, scripture_text,
		       artwork_url, artwork_alt, artwork_width, artwork_height, card_url
		FROM themes
		WHERE year <= $1
		ORDER BY year DESC
	`, upTo)
	if err != nil {
		return nil, fmt.Errorf("loading themes: %w", err)
	}
	out, err := pgx.CollectRows(rows, func(row pgx.CollectableRow) (Theme, error) {
		var t Theme
		err := row.Scan(&t.ID, &t.Year, &t.Title, &t.ScriptureRef, &t.ScriptureVersion, &t.ScriptureText,
			&t.ArtworkURL, &t.ArtworkAlt, &t.ArtworkWidth, &t.ArtworkHeight, &t.CardURL)
		return t, err
	})
	if err != nil {
		return nil, fmt.Errorf("loading themes: %w", err)
	}
	return out, nil
}

// LatestShared is the newest thing under a theme that somebody other than
// `notBy` shared, or nil. Private ones do not count, or even show that they exist.
func (r *PostgresRepository) LatestShared(ctx context.Context, themeID, coupleID, notBy uuid.UUID) (*Latest, error) {
	var l Latest
	err := r.db.Q(ctx).QueryRow(ctx, `
		SELECT kind, date
		FROM theme_entries
		WHERE theme_id = $1 AND couple_id = $2 AND author_id <> $3 AND NOT private
		ORDER BY date DESC, created_at DESC
		LIMIT 1
	`, themeID, coupleID, notBy).Scan(&l.Kind, &l.Date)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, nil
	}
	if err != nil {
		return nil, fmt.Errorf("loading the latest entry: %w", err)
	}
	return &l, nil
}

const lineColumns = `id, author_id, kind, title, text, reference`

func scanLine(row pgx.Row) (Line, error) {
	var l Line
	err := row.Scan(&l.ID, &l.AuthorID, &l.Kind, &l.Title, &l.Text, &l.Reference)
	return l, err
}

// Lines is the theme's own first, in their order, then the couple's as they were added.
func (r *PostgresRepository) Lines(ctx context.Context, themeID, coupleID uuid.UUID) ([]Line, error) {
	rows, err := r.db.Q(ctx).Query(ctx, `
		SELECT `+lineColumns+`
		FROM theme_lines
		WHERE theme_id = $1 AND (couple_id IS NULL OR couple_id = $2)
		ORDER BY (couple_id IS NOT NULL), position, created_at, id
	`, themeID, coupleID)
	if err != nil {
		return nil, fmt.Errorf("loading lines: %w", err)
	}
	out, err := pgx.CollectRows(rows, func(row pgx.CollectableRow) (Line, error) { return scanLine(row) })
	if err != nil {
		return nil, fmt.Errorf("loading lines: %w", err)
	}
	return out, nil
}

func (r *PostgresRepository) AddLine(ctx context.Context, themeID, coupleID uuid.UUID, l Line, at time.Time) (Line, error) {
	id, err := uuid.NewV7()
	if err != nil {
		return Line{}, fmt.Errorf("generating line id: %w", err)
	}
	added, err := scanLine(r.db.Q(ctx).QueryRow(ctx, `
		INSERT INTO theme_lines (id, theme_id, couple_id, author_id, kind, text, created_at, updated_at)
		VALUES ($1, $2, $3, $4, $5, $6, $7, $7)
		RETURNING `+lineColumns,
		id, themeID, coupleID, l.AuthorID, l.Kind, l.Text, at))
	if err != nil {
		return Line{}, fmt.Errorf("adding a line: %w", err)
	}
	return added, nil
}

func (r *PostgresRepository) UpdateLine(ctx context.Context, coupleID, id uuid.UUID, text string, at time.Time) (Line, error) {
	l, err := scanLine(r.db.Q(ctx).QueryRow(ctx, `
		UPDATE theme_lines SET text = $3, updated_at = $4
		WHERE couple_id = $1 AND id = $2
		RETURNING `+lineColumns,
		coupleID, id, text, at))
	if errors.Is(err, pgx.ErrNoRows) {
		return Line{}, ErrNotFound
	}
	if err != nil {
		return Line{}, fmt.Errorf("updating a line: %w", err)
	}
	return l, nil
}

func (r *PostgresRepository) DeleteLine(ctx context.Context, coupleID, id uuid.UUID) error {
	tag, err := r.db.Q(ctx).Exec(ctx, `DELETE FROM theme_lines WHERE couple_id = $1 AND id = $2`, coupleID, id)
	if err != nil {
		return fmt.Errorf("deleting a line: %w", err)
	}
	if tag.RowsAffected() == 0 {
		return ErrNotFound
	}
	return nil
}

const entryColumns = `id, author_id, kind, private, line_id, text, date`

func scanEntry(row pgx.Row) (Entry, error) {
	var e Entry
	err := row.Scan(&e.ID, &e.AuthorID, &e.Kind, &e.Private, &e.LineID, &e.Text, &e.Date)
	return e, err
}

func (r *PostgresRepository) Entries(ctx context.Context, themeID, coupleID, reader uuid.UUID) ([]Entry, error) {
	rows, err := r.db.Q(ctx).Query(ctx, `
		SELECT `+entryColumns+`
		FROM theme_entries
		WHERE theme_id = $1 AND couple_id = $2 AND (NOT private OR author_id = $3)
		ORDER BY date DESC, created_at DESC, id DESC
	`, themeID, coupleID, reader)
	if err != nil {
		return nil, fmt.Errorf("loading entries: %w", err)
	}
	out, err := pgx.CollectRows(rows, func(row pgx.CollectableRow) (Entry, error) { return scanEntry(row) })
	if err != nil {
		return nil, fmt.Errorf("loading entries: %w", err)
	}
	return out, nil
}

// Entry is one of this person's own.
func (r *PostgresRepository) Entry(ctx context.Context, coupleID, authorID, id uuid.UUID) (Entry, error) {
	e, err := scanEntry(r.db.Q(ctx).QueryRow(ctx, `
		SELECT `+entryColumns+`
		FROM theme_entries
		WHERE couple_id = $1 AND author_id = $2 AND id = $3
	`, coupleID, authorID, id))
	if errors.Is(err, pgx.ErrNoRows) {
		return Entry{}, ErrNotFound
	}
	if err != nil {
		return Entry{}, fmt.Errorf("loading an entry: %w", err)
	}
	return e, nil
}

func (r *PostgresRepository) AddEntry(ctx context.Context, themeID, coupleID uuid.UUID, e Entry, at time.Time) (Entry, error) {
	id, err := uuid.NewV7()
	if err != nil {
		return Entry{}, fmt.Errorf("generating entry id: %w", err)
	}
	added, err := scanEntry(r.db.Q(ctx).QueryRow(ctx, `
		INSERT INTO theme_entries (id, theme_id, couple_id, author_id, kind, private, line_id, text, date, created_at, updated_at)
		VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $10)
		RETURNING `+entryColumns,
		id, themeID, coupleID, e.AuthorID, e.Kind, e.Private, e.LineID, e.Text, e.Date, at))
	if err != nil {
		return Entry{}, fmt.Errorf("writing an entry: %w", err)
	}
	return added, nil
}

func (r *PostgresRepository) UpdateEntry(ctx context.Context, coupleID uuid.UUID, e Entry, at time.Time) (Entry, error) {
	updated, err := scanEntry(r.db.Q(ctx).QueryRow(ctx, `
		UPDATE theme_entries SET text = $4, private = $5, updated_at = $6
		WHERE couple_id = $1 AND author_id = $2 AND id = $3
		RETURNING `+entryColumns,
		coupleID, e.AuthorID, e.ID, e.Text, e.Private, at))
	if errors.Is(err, pgx.ErrNoRows) {
		return Entry{}, ErrNotFound
	}
	if err != nil {
		return Entry{}, fmt.Errorf("updating an entry: %w", err)
	}
	return updated, nil
}

func (r *PostgresRepository) DeleteEntry(ctx context.Context, coupleID, authorID, id uuid.UUID) error {
	tag, err := r.db.Q(ctx).Exec(ctx, `
		DELETE FROM theme_entries WHERE couple_id = $1 AND author_id = $2 AND id = $3
	`, coupleID, authorID, id)
	if err != nil {
		return fmt.Errorf("deleting an entry: %w", err)
	}
	if tag.RowsAffected() == 0 {
		return ErrNotFound
	}
	return nil
}
