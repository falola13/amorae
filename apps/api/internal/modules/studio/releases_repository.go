package studio

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"

	"github.com/falola13/amorae/apps/api/internal/platform/database"
)

const releaseColumns = `r.id, r.published_revision, r.position, r.opens_at, to_char(r.local_date, 'YYYY-MM-DD'),
	to_char(r.local_time, 'HH24:MI'), r.utc_offset_minutes, r.label, r.presentation_version, r.theme, r.scenes, r.blocks,
	r.notify, r.cancelled_at, r.created_at`

// scanRelease reads releaseColumns, and whatever a query selects after them.
func scanRelease(registry *Registry, row pgx.Row, more ...any) (Snapshot, error) {
	var s Snapshot
	var theme, scenes, blocks []byte
	dst := append([]any{&s.ID, &s.PublishedRevision, &s.Position, &s.OpensAt, &s.LocalDate, &s.LocalTime, &s.OffsetMinutes,
		&s.Label, &s.PresentationVersion, &theme, &scenes, &blocks, &s.Notify, &s.CancelledAt, &s.CreatedAt}, more...)
	if err := row.Scan(dst...); err != nil {
		return Snapshot{}, err
	}
	if err := errors.Join(json.Unmarshal(theme, &s.Theme), json.Unmarshal(scenes, &s.Scenes)); err != nil {
		return Snapshot{}, fmt.Errorf("reading a stored chapter: %w", err)
	}
	var err error
	s.Blocks, err = registry.decodeBlocks(blocks)
	s.OpensAt = s.OpensAt.UTC()
	return s, err
}

func (r *PostgresRepository) Releases(ctx context.Context, id uuid.UUID) ([]Snapshot, error) {
	rows, err := r.db.Q(ctx).Query(ctx, `SELECT `+releaseColumns+` FROM studio_releases r
		WHERE r.experience_id = $1 ORDER BY r.opens_at, r.position`, id)
	if err != nil {
		return nil, fmt.Errorf("loading chapters: %w", err)
	}
	out, err := pgx.CollectRows(rows, func(row pgx.CollectableRow) (Snapshot, error) { return scanRelease(r.registry, row) })
	if err != nil {
		return nil, fmt.Errorf("loading chapters: %w", err)
	}
	return out, nil
}

func (r *PostgresRepository) ReplaceFuture(ctx context.Context, id uuid.UUID, with []Snapshot, now time.Time) error {
	// The one delete in the module that could reach an opened chapter, so the
	// database is asked not to as well.
	if _, err := r.exec(ctx, "replacing chapters", `
		DELETE FROM studio_releases WHERE experience_id = $1 AND (cancelled_at IS NOT NULL OR opens_at > $2)`, id, now); err != nil {
		return err
	}
	for _, s := range with {
		theme, err1 := json.Marshal(s.Theme)
		scenes, err2 := json.Marshal(s.Scenes)
		blocks, err3 := json.Marshal(s.Blocks)
		if err := errors.Join(err1, err2, err3); err != nil {
			return fmt.Errorf("encoding a chapter: %w", err)
		}
		if _, err := r.exec(ctx, "publishing a chapter", `
			INSERT INTO studio_releases (experience_id, id, published_revision, position, opens_at, local_date, local_time,
				utc_offset_minutes, label, presentation_version, theme, scenes, blocks, notify, created_at)
			VALUES ($1, $2, $3, $4, $5, $6, $7::text::time, $8, $9, $10, $11, $12, $13, $14, $15)`,
			id, s.ID, s.PublishedRevision, s.Position, s.OpensAt, s.LocalDate, s.LocalTime, s.OffsetMinutes, s.Label,
			s.PresentationVersion, theme, scenes, blocks, s.Notify, s.CreatedAt); err != nil {
			return err
		}
		if _, err := r.exec(ctx, "publishing a chapter's photos", `
			INSERT INTO studio_release_assets (experience_id, release_id, asset_id)
			SELECT $1, $2, unnest($3::uuid[])`, id, s.ID, assetsOf(s.Blocks)); err != nil {
			return err
		}
	}
	return nil
}

func (r *PostgresRepository) Reactions(ctx context.Context, id uuid.UUID) (map[uuid.UUID]string, error) {
	rows, err := r.db.Q(ctx).Query(ctx, `SELECT release_id, reaction FROM studio_interactions
		WHERE experience_id = $1 AND reaction IS NOT NULL`, id)
	if err != nil {
		return nil, fmt.Errorf("loading reactions: %w", err)
	}
	defer rows.Close()
	out := map[uuid.UUID]string{}
	for rows.Next() {
		var release uuid.UUID
		var reaction string
		if err := rows.Scan(&release, &reaction); err != nil {
			return nil, fmt.Errorf("loading reactions: %w", err)
		}
		out[release] = reaction
	}
	return out, rows.Err()
}

const assetColumns = `a.id, a.state, a.provider_key, COALESCE(a.provider_version, 0), a.mime_type, a.byte_count,
	COALESCE(a.width, 0), COALESCE(a.height, 0), a.created_at`

func scanAsset(row pgx.Row) (Asset, error) {
	var a Asset
	err := row.Scan(&a.ID, &a.State, &a.Key, &a.Version, &a.MIME, &a.Bytes, &a.Width, &a.Height, &a.CreatedAt)
	if errors.Is(err, pgx.ErrNoRows) {
		return Asset{}, ErrNotFound
	}
	return a, err
}

func (r *PostgresRepository) MediaUse(ctx context.Context, userID, id uuid.UUID, pendingSince time.Time) (MediaUse, error) {
	if err := r.turn(ctx, "media", userID); err != nil {
		return MediaUse{}, err
	}
	var u MediaUse
	// A file two experiences share is stored once, so it counts once.
	err := r.db.Q(ctx).QueryRow(ctx, `
		SELECT (SELECT count(*) FROM studio_assets WHERE experience_id = $2 AND state = 'ready'),
		       (SELECT count(*) FROM studio_assets WHERE experience_id = $2 AND state = 'pending' AND created_at > $3),
		       (SELECT COALESCE(sum(byte_count), 0) FROM (
		           SELECT DISTINCT ON (provider_key) byte_count FROM studio_assets WHERE creator_id = $1) files)`,
		userID, id, pendingSince).Scan(&u.Ready, &u.Pending, &u.UserBytes)
	if err != nil {
		return MediaUse{}, fmt.Errorf("counting photos: %w", err)
	}
	return u, nil
}

func (r *PostgresRepository) AddAsset(ctx context.Context, id, userID uuid.UUID, a Asset) error {
	var version, width, height, confirmed any
	if a.State == AssetReady {
		version, width, height, confirmed = a.Version, a.Width, a.Height, a.CreatedAt
	}
	_, err := r.exec(ctx, "adding a photo", `
		INSERT INTO studio_assets (id, experience_id, creator_id, kind, state, provider_key, provider_version, mime_type,
			byte_count, width, height, created_at, confirmed_at)
		VALUES ($1, $2, $3, 'image', $4, $5, $6, $7, $8, $9, $10, $11, $12)`,
		a.ID, id, userID, a.State, a.Key, version, a.MIME, a.Bytes, width, height, a.CreatedAt, confirmed)
	return err
}

func (r *PostgresRepository) ReadyAsset(ctx context.Context, id, assetID uuid.UUID, f StoredFile, at time.Time) (Asset, error) {
	mime := "image/" + f.Format
	if f.Format == "jpg" {
		mime = "image/jpeg"
	}
	a, err := scanAsset(r.db.Q(ctx).QueryRow(ctx, `
		UPDATE studio_assets a SET state = 'ready', provider_version = $3, byte_count = $4, width = $5, height = $6,
			mime_type = $7, confirmed_at = $8
		WHERE a.experience_id = $1 AND a.id = $2 AND a.state = 'pending'
		RETURNING `+assetColumns, id, assetID, f.Version, f.Bytes, f.Width, f.Height, mime, at))
	if errors.Is(err, ErrNotFound) {
		// Confirmed twice at once: the other one did it.
		return scanAsset(r.db.Q(ctx).QueryRow(ctx, `SELECT `+assetColumns+` FROM studio_assets a
			WHERE a.experience_id = $1 AND a.id = $2`, id, assetID))
	}
	return a, err
}

func (r *PostgresRepository) Assets(ctx context.Context, id uuid.UUID) ([]Asset, error) {
	rows, err := r.db.Q(ctx).Query(ctx, `SELECT `+assetColumns+` FROM studio_assets a
		WHERE a.experience_id = $1 ORDER BY a.created_at, a.id`, id)
	if err != nil {
		return nil, fmt.Errorf("listing photos: %w", err)
	}
	out, err := pgx.CollectRows(rows, func(row pgx.CollectableRow) (Asset, error) { return scanAsset(row) })
	if err != nil {
		return nil, fmt.Errorf("listing photos: %w", err)
	}
	return out, nil
}

// AssetInUse looks at the draft, every kept version and every chapter. An ID
// is thirty-six characters nobody else has, so finding it as text is enough.
func (r *PostgresRepository) AssetInUse(ctx context.Context, id, assetID uuid.UUID) (bool, error) {
	var used bool
	err := r.db.Q(ctx).QueryRow(ctx, `
		SELECT EXISTS (SELECT 1 FROM studio_experiences WHERE id = $1 AND position($2 IN draft::text) > 0)
		    OR EXISTS (SELECT 1 FROM studio_versions WHERE experience_id = $1 AND position($2 IN document::text) > 0)
		    OR EXISTS (SELECT 1 FROM studio_release_assets WHERE experience_id = $1 AND asset_id = $2::text::uuid)`,
		id, assetID.String()).Scan(&used)
	if err != nil {
		return false, fmt.Errorf("checking a photo: %w", err)
	}
	return used, nil
}

func (r *PostgresRepository) DeleteAsset(ctx context.Context, id, assetID uuid.UUID) error {
	n, err := r.exec(ctx, "deleting a photo", `DELETE FROM studio_assets WHERE experience_id = $1 AND id = $2`, id, assetID)
	if err == nil && n == 0 {
		return ErrNotFound
	}
	return err
}

func (r *PostgresRepository) VisibleAsset(ctx context.Context, s Space, viewerID, id, assetID uuid.UUID, now time.Time) (Asset, error) {
	return scanAsset(r.db.Q(ctx).QueryRow(ctx, `
		SELECT `+assetColumns+`
		FROM studio_assets a JOIN studio_experiences e ON e.id = a.experience_id
		WHERE a.id = $1 AND e.id = $2 AND e.couple_id = $3 AND a.state = 'ready' AND (
		    (e.creator_id = $4 AND e.recipient_id = $5)
		    OR (e.recipient_id = $4 AND e.creator_id = $5 AND e.discovery_at <= $6 AND EXISTS (
		        SELECT 1 FROM studio_release_assets ra
		        JOIN studio_releases r ON r.experience_id = ra.experience_id AND r.id = ra.release_id
		        WHERE ra.experience_id = e.id AND ra.asset_id = a.id AND r.opens_at <= $6 AND r.cancelled_at IS NULL)))`,
		assetID, id, s.CoupleID, viewerID, s.PartnerID, now))
}

func (r *PostgresRepository) ExpirePending(ctx context.Context, before time.Time) error {
	_, err := r.exec(ctx, "giving up unfinished uploads",
		`DELETE FROM studio_assets WHERE state = 'pending' AND created_at < $1`, before)
	return err
}

func (r *PostgresRepository) ClaimDeletions(ctx context.Context, now, lease time.Time, limit int) ([]Deletion, error) {
	rows, err := r.db.Q(ctx).Query(ctx, `
		UPDATE studio_asset_deletions d SET next_attempt_at = $2, attempts = attempts + 1
		WHERE provider_key IN (
			SELECT provider_key FROM studio_asset_deletions WHERE next_attempt_at <= $1
			ORDER BY next_attempt_at LIMIT $3 FOR UPDATE SKIP LOCKED)
		RETURNING provider_key, attempts, EXISTS (SELECT 1 FROM studio_assets a WHERE a.provider_key = d.provider_key)`,
		now, lease, limit)
	if err != nil {
		return nil, fmt.Errorf("claiming photos to delete: %w", err)
	}
	out, err := pgx.CollectRows(rows, func(row pgx.CollectableRow) (Deletion, error) {
		var d Deletion
		err := row.Scan(&d.Key, &d.Attempts, &d.StillUsed)
		return d, err
	})
	if err != nil {
		return nil, fmt.Errorf("claiming photos to delete: %w", err)
	}
	return out, nil
}

func (r *PostgresRepository) DeletionDone(ctx context.Context, key string) error {
	_, err := r.exec(ctx, "finishing a deletion", `DELETE FROM studio_asset_deletions WHERE provider_key = $1`, key)
	return err
}

func (r *PostgresRepository) DeletionFailed(ctx context.Context, key, reason string, next time.Time) error {
	_, err := r.exec(ctx, "putting off a deletion",
		`UPDATE studio_asset_deletions SET last_error = $2, next_attempt_at = $3 WHERE provider_key = $1`, key, reason, next)
	return err
}

func (r *PostgresRepository) NextDeletion(ctx context.Context) (*time.Time, error) {
	var next *time.Time
	if err := r.db.Q(ctx).QueryRow(ctx, `SELECT min(next_attempt_at) FROM studio_asset_deletions`).Scan(&next); err != nil {
		return nil, fmt.Errorf("finding the next deletion: %w", err)
	}
	return next, nil
}

// PostgresReader is the recipient's store. Every query in it carries the
// viewer, their partner and the time, and selects nothing that is not due.
type PostgresReader struct {
	db       *database.DB
	registry *Registry
}

func NewPostgresReader(db *database.DB, registry *Registry) *PostgresReader {
	return &PostgresReader{db: db, registry: registry}
}

// visible is the one rule for what a recipient can know exists. $1 viewer,
// $2 couple, $3 partner, $4 now. A cancelled teaser with nothing behind it
// has gone; a chapter that opened never goes.
const visible = `e.recipient_id = $1 AND e.couple_id = $2 AND e.creator_id = $3 AND e.discovery_at <= $4
	AND (due.chapters > 0 OR (e.state = 'published' AND e.countdown AND e.final_at > $4))`

const visibleFrom = `FROM studio_experiences e
	CROSS JOIN LATERAL (
		SELECT count(*) AS chapters, max(r.opens_at) AS latest_at,
		       (array_agg(r.label ORDER BY r.opens_at DESC, r.position DESC))[1] AS latest_label,
		       count(*) FILTER (WHERE i.opened_at IS NULL) AS unopened
		FROM studio_releases r
		LEFT JOIN studio_interactions i ON i.experience_id = r.experience_id AND i.release_id = r.id AND i.recipient_id = $1
		WHERE r.experience_id = e.id AND r.opens_at <= $4 AND r.cancelled_at IS NULL
	) due`

const shellColumns = `e.id, e.state = 'cancelled', e.countdown, e.teaser_title, to_char(e.event_date, 'YYYY-MM-DD'),
	e.timezone, e.final_at, e.discovery_at, due.chapters > 0`

func (s *shell) dst() []any {
	return []any{&s.id, &s.cancelled, &s.countdown, &s.teaser, &s.eventDate, &s.timezone, &s.finalAt, &s.discoveryAt, &s.hasDue}
}

func (r *PostgresReader) summaries(ctx context.Context, now time.Time, more string, args ...any) ([]ReceivedSummary, error) {
	rows, err := r.db.Q(ctx).Query(ctx, `SELECT `+shellColumns+`, due.latest_at, COALESCE(due.latest_label, ''),
		due.unopened, GREATEST(e.discovery_at, due.latest_at) `+visibleFrom+` WHERE `+visible+more, args...)
	if err != nil {
		return nil, fmt.Errorf("listing what was received: %w", err)
	}
	out, err := pgx.CollectRows(rows, func(row pgx.CollectableRow) (ReceivedSummary, error) {
		var s shell
		var out ReceivedSummary
		if err := row.Scan(append(s.dst(), &out.LatestAt, &out.LatestLabel, &out.Unopened, &out.Ordered)...); err != nil {
			return ReceivedSummary{}, err
		}
		out.ID, out.Stage, out.TeaserTitle, out.Countdown = s.id, s.stage(now), s.title(), s.clock(now)
		return out, nil
	})
	if err != nil {
		return nil, fmt.Errorf("listing what was received: %w", err)
	}
	return out, nil
}

func (r *PostgresReader) Received(ctx context.Context, s Space, viewerID uuid.UUID, now time.Time, after *Cursor, limit int) ([]ReceivedSummary, error) {
	at, id := after.args()
	return r.summaries(ctx, now, `
		AND ($5::timestamptz IS NULL OR (GREATEST(e.discovery_at, due.latest_at), e.id) < ($5, $6))
		ORDER BY GREATEST(e.discovery_at, due.latest_at) DESC, e.id DESC LIMIT $7`,
		viewerID, s.CoupleID, s.PartnerID, now, at, id, limit)
}

func (r *PostgresReader) ReceivedFrom(ctx context.Context, s Space, viewerID, eventID uuid.UUID, now time.Time) ([]ReceivedSummary, error) {
	return r.summaries(ctx, now, `
		AND EXISTS (SELECT 1 FROM studio_event_links l WHERE l.experience_id = e.id AND l.event_id = $5)
		ORDER BY GREATEST(e.discovery_at, due.latest_at) DESC, e.id DESC LIMIT 20`,
		viewerID, s.CoupleID, s.PartnerID, now, eventID)
}

func (r *PostgresReader) ReceivedOne(ctx context.Context, s Space, viewerID, id uuid.UUID, now time.Time) (Received, error) {
	var sh shell
	err := r.db.Q(ctx).QueryRow(ctx, `SELECT `+shellColumns+` `+visibleFrom+` WHERE `+visible+` AND e.id = $5`,
		viewerID, s.CoupleID, s.PartnerID, now, id).Scan(sh.dst()...)
	if errors.Is(err, pgx.ErrNoRows) {
		return Received{}, ErrNotFound
	}
	if err != nil {
		return Received{}, fmt.Errorf("loading what was received: %w", err)
	}
	out := Received{ID: sh.id, Stage: sh.stage(now), TeaserTitle: sh.title(), Countdown: sh.clock(now), Chapters: []Chapter{}}

	rows, err := r.db.Q(ctx).Query(ctx, `
		SELECT `+releaseColumns+`, i.opened_at IS NOT NULL, COALESCE(i.reaction, '')
		FROM studio_releases r
		LEFT JOIN studio_interactions i ON i.experience_id = r.experience_id AND i.release_id = r.id AND i.recipient_id = $3
		WHERE r.experience_id = $1 AND r.opens_at <= $2 AND r.cancelled_at IS NULL
		ORDER BY r.opens_at, r.position`, id, now, viewerID)
	if err != nil {
		return Received{}, fmt.Errorf("loading opened chapters: %w", err)
	}
	out.Chapters, err = pgx.CollectRows(rows, func(row pgx.CollectableRow) (Chapter, error) {
		var c Chapter
		var err error
		c.Snapshot, err = scanRelease(r.registry, row, &c.Opened, &c.Reaction)
		return c, err
	})
	if err != nil {
		return Received{}, fmt.Errorf("loading opened chapters: %w", err)
	}

	for i := range out.Chapters {
		c := &out.Chapters[i]
		rows, err := r.db.Q(ctx).Query(ctx, `SELECT `+assetColumns+` FROM studio_release_assets ra
			JOIN studio_assets a ON a.experience_id = ra.experience_id AND a.id = ra.asset_id
			WHERE ra.experience_id = $1 AND ra.release_id = $2`, id, c.ID)
		if err != nil {
			return Received{}, fmt.Errorf("loading a chapter's photos: %w", err)
		}
		if c.Assets, err = pgx.CollectRows(rows, func(row pgx.CollectableRow) (Asset, error) { return scanAsset(row) }); err != nil {
			return Received{}, fmt.Errorf("loading a chapter's photos: %w", err)
		}
	}
	return out, nil
}

// interact writes only against a chapter that is open to this person, which
// the SELECT behind the INSERT decides.
func (r *PostgresReader) interact(ctx context.Context, s Space, viewerID, id, releaseID uuid.UUID, now time.Time, onConflict string, reaction *string) error {
	tag, err := r.db.Q(ctx).Exec(ctx, `
		INSERT INTO studio_interactions (experience_id, release_id, recipient_id, opened_at, reaction, reacted_at)
		SELECT r.experience_id, r.id, e.recipient_id, $6::timestamptz, $7::text, CASE WHEN $7::text IS NOT NULL THEN $6::timestamptz END
		FROM studio_releases r JOIN studio_experiences e ON e.id = r.experience_id
		WHERE e.id = $1 AND r.id = $2 AND e.recipient_id = $3 AND e.couple_id = $4 AND e.creator_id = $5
		  AND e.discovery_at <= $6 AND r.opens_at <= $6 AND r.cancelled_at IS NULL
		ON CONFLICT (experience_id, release_id, recipient_id) DO UPDATE SET `+onConflict,
		id, releaseID, viewerID, s.CoupleID, s.PartnerID, now, reaction)
	if err != nil {
		return fmt.Errorf("remembering a chapter: %w", err)
	}
	if tag.RowsAffected() == 0 {
		return ErrNotFound
	}
	return nil
}

func (r *PostgresReader) MarkOpened(ctx context.Context, s Space, viewerID, id, releaseID uuid.UUID, now time.Time) error {
	return r.interact(ctx, s, viewerID, id, releaseID, now, `opened_at = studio_interactions.opened_at`, nil)
}

func (r *PostgresReader) React(ctx context.Context, s Space, viewerID, id, releaseID uuid.UUID, reaction string, now time.Time) error {
	var value *string
	if reaction != "" {
		value = &reaction
	}
	return r.interact(ctx, s, viewerID, id, releaseID, now,
		`reaction = excluded.reaction, reacted_at = excluded.reacted_at`, value)
}
