package studio

import (
	"context"
	"encoding/json"
	"fmt"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"

	"github.com/falola13/amorae/apps/api/internal/platform/database"
)

// Export is one person's Studio for the file they can download. Photographs
// are named by size and ID, with no address that would open one.
type Export struct {
	Made     []ExportedExperience `json:"made"`
	Received []ExportedReceived   `json:"received"`
	Designs  []ExportedDesign     `json:"designs"`
}

type ExportedExperience struct {
	ID        uuid.UUID         `json:"id"`
	State     State             `json:"state"`
	CreatedAt time.Time         `json:"created_at"`
	Draft     json.RawMessage   `json:"draft"`
	Chapters  []ExportedChapter `json:"chapters"`
	Photos    json.RawMessage   `json:"photos"`
}

type ExportedReceived struct {
	ID       uuid.UUID         `json:"id"`
	Chapters []ExportedChapter `json:"chapters"`
}

type ExportedChapter struct {
	Label     string          `json:"label"`
	OpensAt   time.Time       `json:"opens_at"`
	LocalDate string          `json:"local_date"`
	LocalTime string          `json:"local_time"`
	Blocks    json.RawMessage `json:"blocks"`
	Reaction  string          `json:"reaction,omitempty"`
}

type ExportedDesign struct {
	Name   string          `json:"name"`
	Design json.RawMessage `json:"design"`
}

// Exporter reads across couples, unlike everything else here: an ended one is
// still exportable until it is purged. So it is a store of its own, and each
// query carries its own rule.
type Exporter struct{ db *database.DB }

func NewExporter(db *database.DB) *Exporter { return &Exporter{db: db} }

// theirs is the couples $1 is or was in, and until when they were in each. $3
// is how far back an ended one may still be read.
const theirs = ` JOIN couples c ON c.id = e.couple_id AND (c.dissolved_at IS NULL OR c.dissolved_at > $3)
	JOIN couple_members m ON m.couple_id = c.id AND m.user_id = $1 `

// openedToThem is the chapters that opened while they were still together.
const openedToThem = ` r.cancelled_at IS NULL AND r.opens_at <= LEAST($2, m.ended_at, c.dissolved_at) `

func (x *Exporter) Export(ctx context.Context, userID uuid.UUID, now, endedSince time.Time) (Export, error) {
	out := Export{Made: []ExportedExperience{}, Received: []ExportedReceived{}, Designs: []ExportedDesign{}}

	rows, err := x.db.Q(ctx).Query(ctx, `
		SELECT e.id, e.state, e.created_at, e.draft,
		       (SELECT COALESCE(jsonb_agg(jsonb_build_object('id', a.id, 'type', a.mime_type, 'width', a.width, 'height', a.height)
		           ORDER BY a.created_at, a.id), '[]') FROM studio_assets a WHERE a.experience_id = e.id AND a.state = 'ready')
		FROM studio_experiences e`+theirs+`WHERE e.creator_id = $1 AND e.created_at <= $2 ORDER BY e.created_at, e.id`,
		userID, now, endedSince)
	if err != nil {
		return Export{}, fmt.Errorf("exporting studio: %w", err)
	}
	out.Made, err = pgx.CollectRows(rows, func(row pgx.CollectableRow) (ExportedExperience, error) {
		e := ExportedExperience{Chapters: []ExportedChapter{}}
		err := row.Scan(&e.ID, &e.State, &e.CreatedAt, &e.Draft, &e.Photos)
		e.CreatedAt = e.CreatedAt.UTC()
		return e, err
	})
	if err != nil {
		return Export{}, fmt.Errorf("exporting studio: %w", err)
	}

	made := map[uuid.UUID]*ExportedExperience{}
	for i := range out.Made {
		made[out.Made[i].ID] = &out.Made[i]
	}
	err = x.chapters(ctx, `e.creator_id = $1 AND $2::timestamptz IS NOT NULL`, func(id uuid.UUID, c ExportedChapter) {
		if e := made[id]; e != nil {
			e.Chapters = append(e.Chapters, c)
		}
	}, userID, now, endedSince)
	if err != nil {
		return Export{}, err
	}
	err = x.chapters(ctx, `e.recipient_id = $1 AND`+openedToThem, func(id uuid.UUID, c ExportedChapter) {
		if n := len(out.Received); n == 0 || out.Received[n-1].ID != id {
			out.Received = append(out.Received, ExportedReceived{ID: id})
		}
		last := &out.Received[len(out.Received)-1]
		last.Chapters = append(last.Chapters, c)
	}, userID, now, endedSince)
	if err != nil {
		return Export{}, err
	}

	rows, err = x.db.Q(ctx).Query(ctx, `SELECT name, design FROM studio_designs WHERE creator_id = $1 ORDER BY created_at, id`, userID)
	if err != nil {
		return Export{}, fmt.Errorf("exporting studio designs: %w", err)
	}
	out.Designs, err = pgx.CollectRows(rows, func(row pgx.CollectableRow) (ExportedDesign, error) {
		var d ExportedDesign
		err := row.Scan(&d.Name, &d.Design)
		return d, err
	})
	if err != nil {
		return Export{}, fmt.Errorf("exporting studio designs: %w", err)
	}
	return out, nil
}

func (x *Exporter) chapters(ctx context.Context, where string, each func(uuid.UUID, ExportedChapter), args ...any) error {
	rows, err := x.db.Q(ctx).Query(ctx, `
		SELECT e.id, r.label, r.opens_at, to_char(r.local_date, 'YYYY-MM-DD'), to_char(r.local_time, 'HH24:MI'), r.blocks, COALESCE(i.reaction, '')
		FROM studio_releases r JOIN studio_experiences e ON e.id = r.experience_id`+theirs+`
		LEFT JOIN studio_interactions i ON i.experience_id = r.experience_id AND i.release_id = r.id
		WHERE `+where+` ORDER BY e.created_at, e.id, r.opens_at, r.position`, args...)
	if err != nil {
		return fmt.Errorf("exporting studio chapters: %w", err)
	}
	defer rows.Close()
	for rows.Next() {
		var id uuid.UUID
		var c ExportedChapter
		if err := rows.Scan(&id, &c.Label, &c.OpensAt, &c.LocalDate, &c.LocalTime, &c.Blocks, &c.Reaction); err != nil {
			return fmt.Errorf("exporting studio chapters: %w", err)
		}
		c.OpensAt = c.OpensAt.UTC()
		each(id, c)
	}
	if err := rows.Err(); err != nil {
		return fmt.Errorf("exporting studio chapters: %w", err)
	}
	return nil
}
