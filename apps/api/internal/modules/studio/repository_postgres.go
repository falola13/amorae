package studio

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgconn"

	"github.com/falola13/amorae/apps/api/internal/platform/database"
)

// PostgresRepository is the creator's store, and the worker's chore.
type PostgresRepository struct {
	db       *database.DB
	registry *Registry
}

func NewPostgresRepository(db *database.DB, registry *Registry) *PostgresRepository {
	return &PostgresRepository{db: db, registry: registry}
}

// HoldCouple locks the couple's row, which leaving a couple also writes, so a
// publish and a goodbye cannot pass each other.
func (r *PostgresRepository) HoldCouple(ctx context.Context, s Space, userID uuid.UUID) error {
	var live int
	err := r.db.Q(ctx).QueryRow(ctx, `
		SELECT (SELECT count(*) FROM couple_members m
		        WHERE m.couple_id = c.id AND m.user_id IN ($2, $3) AND m.ended_at IS NULL)
		FROM couples c
		WHERE c.id = $1 AND c.dissolved_at IS NULL
		FOR SHARE OF c
	`, s.CoupleID, userID, s.PartnerID).Scan(&live)
	if errors.Is(err, pgx.ErrNoRows) || (err == nil && live != 2) {
		return ErrNotFound
	}
	if err != nil {
		return fmt.Errorf("holding the couple: %w", err)
	}
	return nil
}

// aheadOfPublished compares the documents, not the revisions: linking an event
// raises the revision and changes nothing the recipient would see.
const aheadOfPublished = `(e.state = 'published' AND e.revision > e.published_revision AND e.draft IS DISTINCT FROM (
		SELECT v.document FROM studio_versions v
		WHERE v.experience_id = e.id AND v.kind = 'published' AND v.revision = e.published_revision))`

func (r *PostgresRepository) Own(ctx context.Context, s Space, userID, id uuid.UUID, lock bool) (Experience, error) {
	query := `
		SELECT id, couple_id, creator_id, recipient_id, state, revision, published_revision, ` + aheadOfPublished + `, draft,
		       discovery_at, final_at, created_at, updated_at
		FROM studio_experiences e
		WHERE id = $1 AND creator_id = $2 AND couple_id = $3 AND recipient_id = $4`
	if lock {
		query += ` FOR UPDATE`
	}
	var e Experience
	var draft []byte
	err := r.db.Q(ctx).QueryRow(ctx, query, id, userID, s.CoupleID, s.PartnerID).Scan(
		&e.ID, &e.CoupleID, &e.CreatorID, &e.RecipientID, &e.State, &e.Revision, &e.PublishedRevision, &e.Ahead, &draft,
		&e.DiscoveryAt, &e.FinalAt, &e.CreatedAt, &e.UpdatedAt)
	if errors.Is(err, pgx.ErrNoRows) {
		return Experience{}, ErrNotFound
	}
	if err != nil {
		return Experience{}, fmt.Errorf("loading an experience: %w", err)
	}
	e.Document, err = r.registry.ParseDocument(draft)
	return e, err
}

const summaryColumns = `e.id, e.draft->>'title', e.draft->>'occasion', COALESCE(e.draft->>'occasion_label', ''),
	e.draft->>'event_date', e.draft->'theme'->>'template_id', e.state, e.revision, e.published_revision, ` + aheadOfPublished + `,
	e.discovery_at, e.final_at, e.updated_at`

func scanSummary(row pgx.CollectableRow) (Summary, error) {
	var s Summary
	err := row.Scan(&s.ID, &s.Title, &s.Occasion, &s.OccasionLabel, &s.EventDate, &s.TemplateID, &s.State,
		&s.Revision, &s.PublishedRevision, &s.Ahead, &s.DiscoveryAt, &s.FinalAt, &s.UpdatedAt)
	return s, err
}

func (r *PostgresRepository) summaries(ctx context.Context, where string, args ...any) ([]Summary, error) {
	rows, err := r.db.Q(ctx).Query(ctx, `SELECT `+summaryColumns+` FROM studio_experiences e `+where, args...)
	if err != nil {
		return nil, fmt.Errorf("listing experiences: %w", err)
	}
	out, err := pgx.CollectRows(rows, scanSummary)
	if err != nil {
		return nil, fmt.Errorf("listing experiences: %w", err)
	}
	return out, nil
}

func (c *Cursor) args() (*time.Time, *uuid.UUID) {
	if c == nil {
		return nil, nil
	}
	return &c.At, &c.ID
}

func (r *PostgresRepository) OwnList(ctx context.Context, s Space, userID uuid.UUID, after *Cursor, limit int) ([]Summary, error) {
	at, id := after.args()
	return r.summaries(ctx, `
		WHERE e.creator_id = $1 AND e.couple_id = $2 AND e.recipient_id = $3
		  AND ($4::timestamptz IS NULL OR (e.updated_at, e.id) < ($4, $5))
		ORDER BY e.updated_at DESC, e.id DESC LIMIT $6`, userID, s.CoupleID, s.PartnerID, at, id, limit)
}

func (r *PostgresRepository) LinkedTo(ctx context.Context, s Space, userID, eventID uuid.UUID) ([]Summary, error) {
	return r.summaries(ctx, `
		JOIN studio_event_links l ON l.experience_id = e.id
		WHERE l.event_id = $4 AND e.creator_id = $1 AND e.couple_id = $2 AND e.recipient_id = $3
		ORDER BY e.updated_at DESC, e.id DESC LIMIT 20`, userID, s.CoupleID, s.PartnerID, eventID)
}

func (r *PostgresRepository) Drafts(ctx context.Context, userID uuid.UUID) (int, error) {
	// Two creates at once take turns, or both could take the last place.
	if err := r.turn(ctx, "drafts", userID); err != nil {
		return 0, err
	}
	var n int
	if err := r.db.Q(ctx).QueryRow(ctx,
		`SELECT count(*) FROM studio_experiences WHERE creator_id = $1 AND state = 'draft'`, userID).Scan(&n); err != nil {
		return 0, fmt.Errorf("counting drafts: %w", err)
	}
	return n, nil
}

// turn queues one person's counted writes behind each other until commit.
func (r *PostgresRepository) turn(ctx context.Context, what string, userID uuid.UUID) error {
	if _, err := r.db.Q(ctx).Exec(ctx, `SELECT pg_advisory_xact_lock(hashtextextended($1, 0))`,
		"studio:"+what+":"+userID.String()); err != nil {
		return fmt.Errorf("taking a turn: %w", err)
	}
	return nil
}

func (r *PostgresRepository) exec(ctx context.Context, doing, sql string, args ...any) (int64, error) {
	tag, err := r.db.Q(ctx).Exec(ctx, sql, args...)
	if err != nil {
		return 0, fmt.Errorf("%s: %w", doing, err)
	}
	return tag.RowsAffected(), nil
}

func (r *PostgresRepository) Create(ctx context.Context, e Experience) error {
	draft, err := json.Marshal(e.Document)
	if err != nil {
		return fmt.Errorf("encoding a draft: %w", err)
	}
	_, err = r.exec(ctx, "creating an experience", `
		INSERT INTO studio_experiences (id, couple_id, creator_id, recipient_id, state, revision, schema_version, draft, created_at, updated_at)
		VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $9)`,
		e.ID, e.CoupleID, e.CreatorID, e.RecipientID, e.State, e.Revision, e.Document.SchemaVersion, draft, e.CreatedAt)
	return err
}

func (r *PostgresRepository) SaveDraft(ctx context.Context, id uuid.UUID, d Document, revision int64, at time.Time) error {
	draft, err := json.Marshal(d)
	if err != nil {
		return fmt.Errorf("encoding a draft: %w", err)
	}
	// The caller holds the row; the revision is checked again all the same.
	n, err := r.exec(ctx, "saving a draft", `
		UPDATE studio_experiences SET draft = $2, schema_version = $3, revision = $4, updated_at = $5
		WHERE id = $1 AND revision = $4 - 1`, id, draft, d.SchemaVersion, revision, at)
	if err == nil && n == 0 {
		return ErrRevisionConflict
	}
	return err
}

func (r *PostgresRepository) SaveShell(ctx context.Context, e Experience, p Plan) error {
	_, err := r.exec(ctx, "publishing an experience", `
		UPDATE studio_experiences
		SET state = 'published', published_revision = $2, event_date = $3, timezone = $4, countdown = $5,
		    teaser_title = $6, starts_at = $7, discovery_at = $8, final_at = $9, cancelled_at = NULL
		WHERE id = $1`,
		e.ID, e.PublishedRevision, e.Document.EventDate, e.Document.Timezone, e.Document.Discovery.Mode == discoverCountdown,
		e.Document.Discovery.TeaserTitle, p.StartsAt, e.DiscoveryAt, e.FinalAt)
	return err
}

func (r *PostgresRepository) Cancel(ctx context.Context, e Experience, at time.Time) error {
	if _, err := r.exec(ctx, "cancelling an experience", `
		UPDATE studio_experiences SET state = 'cancelled', cancelled_at = $2, updated_at = $2, discovery_at = $3, final_at = $4
		WHERE id = $1`, e.ID, at, e.DiscoveryAt, e.FinalAt); err != nil {
		return err
	}
	_, err := r.exec(ctx, "cancelling chapters", `
		UPDATE studio_releases SET cancelled_at = $2
		WHERE experience_id = $1 AND cancelled_at IS NULL AND opens_at > $2`, e.ID, at)
	return err
}

func (r *PostgresRepository) Delete(ctx context.Context, id uuid.UUID) error {
	_, err := r.exec(ctx, "deleting an experience", `DELETE FROM studio_experiences WHERE id = $1`, id)
	return err
}

func (r *PostgresRepository) AddVersion(ctx context.Context, id uuid.UUID, v Version, keepManual int) error {
	document, err := json.Marshal(v.Document)
	if err != nil {
		return fmt.Errorf("encoding a version: %w", err)
	}
	n, err := r.exec(ctx, "saving a version", `
		INSERT INTO studio_versions (id, experience_id, revision, kind, document, created_at)
		VALUES ($1, $2, $3, $4, $5, $6)
		ON CONFLICT (experience_id, revision, kind) DO NOTHING`, v.ID, id, v.Revision, v.Kind, document, v.CreatedAt)
	if err != nil || n == 0 {
		return err
	}
	// Published ones are never pruned: they are the record of what was sent.
	_, err = r.exec(ctx, "pruning versions", `
		DELETE FROM studio_versions WHERE experience_id = $1 AND kind = 'manual' AND id NOT IN (
			SELECT id FROM studio_versions WHERE experience_id = $1 AND kind = 'manual'
			ORDER BY revision DESC LIMIT $2)`, id, keepManual)
	return err
}

func (r *PostgresRepository) Versions(ctx context.Context, id uuid.UUID) ([]Version, error) {
	rows, err := r.db.Q(ctx).Query(ctx, `
		SELECT id, revision, kind, document->>'title', created_at FROM studio_versions
		WHERE experience_id = $1 ORDER BY created_at DESC, revision DESC LIMIT 50`, id)
	if err != nil {
		return nil, fmt.Errorf("listing versions: %w", err)
	}
	out, err := pgx.CollectRows(rows, func(row pgx.CollectableRow) (Version, error) {
		var v Version
		err := row.Scan(&v.ID, &v.Revision, &v.Kind, &v.Title, &v.CreatedAt)
		return v, err
	})
	if err != nil {
		return nil, fmt.Errorf("listing versions: %w", err)
	}
	return out, nil
}

func (r *PostgresRepository) version(ctx context.Context, where string, args ...any) (Version, error) {
	var v Version
	var raw []byte
	err := r.db.Q(ctx).QueryRow(ctx, `
		SELECT id, revision, kind, document, created_at FROM studio_versions WHERE experience_id = $1 AND `+where, args...).
		Scan(&v.ID, &v.Revision, &v.Kind, &raw, &v.CreatedAt)
	if errors.Is(err, pgx.ErrNoRows) {
		return Version{}, ErrNotFound
	}
	if err != nil {
		return Version{}, fmt.Errorf("loading a version: %w", err)
	}
	v.Document, err = r.registry.ParseDocument(raw)
	return v, err
}

func (r *PostgresRepository) Version(ctx context.Context, id, versionID uuid.UUID) (Version, error) {
	return r.version(ctx, `id = $2`, id, versionID)
}

func (r *PostgresRepository) PublishedVersion(ctx context.Context, id uuid.UUID) (Version, error) {
	return r.version(ctx, `kind = 'published' ORDER BY revision DESC LIMIT 1`, id)
}

func (r *PostgresRepository) LinkTo(ctx context.Context, id uuid.UUID, l Link) error {
	var start *string
	if l.Reviewed.StartTime != "" {
		start = &l.Reviewed.StartTime
	}
	_, err := r.exec(ctx, "linking an event", `
		INSERT INTO studio_event_links (experience_id, event_id, reviewed_date, reviewed_start_time, reviewed_timezone, reviewed_at)
		VALUES ($1, $2, $3, $4::text::time, $5, $6)
		ON CONFLICT (experience_id) DO UPDATE SET event_id = excluded.event_id, reviewed_date = excluded.reviewed_date,
			reviewed_start_time = excluded.reviewed_start_time, reviewed_timezone = excluded.reviewed_timezone,
			reviewed_at = excluded.reviewed_at`,
		id, l.EventID, l.Reviewed.Date, start, l.Reviewed.Timezone, l.ReviewedAt)
	// The event went between being read and being linked.
	var pg *pgconn.PgError
	if errors.As(err, &pg) && pg.Code == "23503" {
		return ErrSourceChanged
	}
	return err
}

func (r *PostgresRepository) Unlink(ctx context.Context, id uuid.UUID) error {
	_, err := r.exec(ctx, "unlinking an event", `DELETE FROM studio_event_links WHERE experience_id = $1`, id)
	return err
}

func (r *PostgresRepository) LinkOf(ctx context.Context, id uuid.UUID) (*Link, error) {
	var l Link
	err := r.db.Q(ctx).QueryRow(ctx, `
		SELECT event_id, to_char(reviewed_date, 'YYYY-MM-DD'), COALESCE(to_char(reviewed_start_time, 'HH24:MI'), ''),
		       reviewed_timezone, reviewed_at
		FROM studio_event_links WHERE experience_id = $1`, id).
		Scan(&l.EventID, &l.Reviewed.Date, &l.Reviewed.StartTime, &l.Reviewed.Timezone, &l.ReviewedAt)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, nil
	}
	if err != nil {
		return nil, fmt.Errorf("loading an event link: %w", err)
	}
	return &l, nil
}

const designColumns = `id, name, revision, design, updated_at`

func (r *PostgresRepository) scanDesign(row pgx.Row) (SavedDesign, error) {
	var d SavedDesign
	var raw []byte
	if err := row.Scan(&d.ID, &d.Name, &d.Revision, &raw, &d.UpdatedAt); err != nil {
		return SavedDesign{}, err
	}
	var err error
	d.Design, err = r.registry.ParseDesign(raw)
	return d, err
}

func (r *PostgresRepository) Designs(ctx context.Context, s Space, userID uuid.UUID, after *Cursor, limit int) ([]SavedDesign, error) {
	at, id := after.args()
	rows, err := r.db.Q(ctx).Query(ctx, `SELECT `+designColumns+` FROM studio_designs
		WHERE couple_id = $1 AND creator_id = $2 AND ($3::timestamptz IS NULL OR (updated_at, id) < ($3, $4))
		ORDER BY updated_at DESC, id DESC LIMIT $5`, s.CoupleID, userID, at, id, limit)
	if err != nil {
		return nil, fmt.Errorf("listing designs: %w", err)
	}
	out, err := pgx.CollectRows(rows, func(row pgx.CollectableRow) (SavedDesign, error) { return r.scanDesign(row) })
	if err != nil {
		return nil, fmt.Errorf("listing designs: %w", err)
	}
	return out, nil
}

func (r *PostgresRepository) Design(ctx context.Context, s Space, userID, id uuid.UUID) (SavedDesign, error) {
	d, err := r.scanDesign(r.db.Q(ctx).QueryRow(ctx, `SELECT `+designColumns+` FROM studio_designs
		WHERE id = $1 AND couple_id = $2 AND creator_id = $3`, id, s.CoupleID, userID))
	if errors.Is(err, pgx.ErrNoRows) {
		return SavedDesign{}, ErrNotFound
	}
	return d, err
}

// keepDesigns is far more than anybody names by hand, and an end to it.
const keepDesigns = 50

func (r *PostgresRepository) AddDesign(ctx context.Context, s Space, userID uuid.UUID, d SavedDesign) error {
	raw, err := json.Marshal(d.Design)
	if err != nil {
		return fmt.Errorf("encoding a design: %w", err)
	}
	n, err := r.exec(ctx, "saving a design", `
		INSERT INTO studio_designs (id, couple_id, creator_id, name, revision, schema_version, design, created_at, updated_at)
		SELECT $1, $2, $3, $4, $5, $6, $7, $8, $8
		WHERE (SELECT count(*) FROM studio_designs WHERE creator_id = $3) < $9`,
		d.ID, s.CoupleID, userID, d.Name, d.Revision, r.registry.SchemaVersion, raw, d.UpdatedAt, keepDesigns)
	if err == nil && n == 0 {
		return ErrTooManyDesigns
	}
	return err
}

func (r *PostgresRepository) SaveDesign(ctx context.Context, s Space, userID uuid.UUID, d SavedDesign, expected int64) error {
	raw, err := json.Marshal(d.Design)
	if err != nil {
		return fmt.Errorf("encoding a design: %w", err)
	}
	n, err := r.exec(ctx, "saving a design", `
		UPDATE studio_designs SET name = $4, design = $5, revision = revision + 1, updated_at = $6
		WHERE id = $1 AND couple_id = $2 AND creator_id = $3 AND revision = $7`,
		d.ID, s.CoupleID, userID, d.Name, raw, d.UpdatedAt, expected)
	return r.designMissed(ctx, s, userID, d.ID, n, err)
}

func (r *PostgresRepository) DeleteDesign(ctx context.Context, s Space, userID, id uuid.UUID, expected int64) error {
	n, err := r.exec(ctx, "deleting a design", `
		DELETE FROM studio_designs WHERE id = $1 AND couple_id = $2 AND creator_id = $3 AND revision = $4`,
		id, s.CoupleID, userID, expected)
	return r.designMissed(ctx, s, userID, id, n, err)
}

// designMissed tells a stale revision from a design that isn't there.
func (r *PostgresRepository) designMissed(ctx context.Context, s Space, userID, id uuid.UUID, changed int64, err error) error {
	if err != nil || changed > 0 {
		return err
	}
	if _, err := r.Design(ctx, s, userID, id); err != nil {
		return err
	}
	return ErrDesignConflict
}
