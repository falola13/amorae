package studio

import (
	"encoding/base64"
	"fmt"
	"strings"
	"time"

	"github.com/google/uuid"
)

// Two families of shapes, deliberately apart: what a creator sees of their
// own, and what a recipient sees. The second has no field for anything private,
// rather than a private field left empty.

// utc is how every instant is written. The database hands them back in
// whatever zone the server happens to run in.
func utc(t *time.Time) *time.Time {
	if t == nil {
		return nil
	}
	u := t.UTC()
	return &u
}

// --- the creator's ---

type summaryDTO struct {
	ID                uuid.UUID  `json:"id"`
	Title             string     `json:"title"`
	Occasion          string     `json:"occasion"`
	OccasionLabel     string     `json:"occasion_label,omitempty"`
	EventDate         string     `json:"event_date"`
	TemplateID        string     `json:"template_id"`
	State             string     `json:"state"`
	Revision          int64      `json:"revision"`
	PublishedRevision *int64     `json:"published_revision"`
	Unpublished       bool       `json:"unpublished_changes"`
	DiscoveryAt       *time.Time `json:"discovery_at,omitempty"`
	FinalAt           *time.Time `json:"final_at,omitempty"`
	UpdatedAt         time.Time  `json:"updated_at"`
}

// wireState says "archived" for one whose finale has passed. It is worked out
// and never stored, so no job has to run for it to be true.
func wireState(s State, finalAt *time.Time, now time.Time) string {
	if s == StatePublished && finalAt != nil && !finalAt.After(now) {
		return "archived"
	}
	return string(s)
}

func toSummaryDTO(s Summary, now time.Time) summaryDTO {
	return summaryDTO{ID: s.ID, Title: s.Title, Occasion: s.Occasion, OccasionLabel: s.OccasionLabel, EventDate: s.EventDate,
		TemplateID: s.TemplateID, State: wireState(s.State, s.FinalAt, now), Revision: s.Revision,
		PublishedRevision: s.PublishedRevision, Unpublished: s.Ahead, DiscoveryAt: utc(s.DiscoveryAt), FinalAt: utc(s.FinalAt), UpdatedAt: s.UpdatedAt.UTC()}
}

type sourceDTO struct {
	EventID      *uuid.UUID   `json:"event_id"`
	LastReviewed Anchor       `json:"last_reviewed"`
	Status       SourceStatus `json:"status"`
	Current      *Anchor      `json:"current_anchor,omitempty"`
}

type openedDTO struct {
	Releases []Release `json:"releases"`
	Blocks   []Block   `json:"blocks"`
}

type draftDTO struct {
	ID                uuid.UUID            `json:"id"`
	RecipientID       uuid.UUID            `json:"recipient_id"`
	Revision          int64                `json:"revision"`
	Document          Document             `json:"document"`
	State             string               `json:"state"`
	UpdatedAt         time.Time            `json:"updated_at"`
	PublishedRevision *int64               `json:"published_revision"`
	Unpublished       bool                 `json:"unpublished_changes"`
	Source            *sourceDTO           `json:"source,omitempty"`
	Opened            openedDTO            `json:"opened"`
	Discovered        bool                 `json:"discovered"`
	Published         []PlannedRelease     `json:"published_schedule"`
	DiscoveryAt       *time.Time           `json:"discovery_at,omitempty"`
	FinalAt           *time.Time           `json:"final_at,omitempty"`
	Reactions         map[uuid.UUID]string `json:"reactions"`
	ServerNow         time.Time            `json:"server_now"`
}

func toDraftDTO(d Draft, now time.Time) draftDTO {
	out := draftDTO{ID: d.ID, RecipientID: d.RecipientID, Revision: d.Revision, Document: d.Document,
		State: wireState(d.State, d.FinalAt, now), UpdatedAt: d.UpdatedAt.UTC(), PublishedRevision: d.PublishedRevision, Unpublished: d.Ahead,
		Opened: openedDTO{Releases: d.OpenedReleases, Blocks: d.OpenedBlocks}, Discovered: d.Discovered,
		Published: d.Published, DiscoveryAt: utc(d.DiscoveryAt), FinalAt: utc(d.FinalAt), Reactions: d.Reactions, ServerNow: now}
	if out.Published == nil {
		out.Published = []PlannedRelease{}
	}
	if out.Reactions == nil {
		out.Reactions = map[uuid.UUID]string{}
	}
	if s := d.Source; s != nil {
		out.Source = &sourceDTO{EventID: s.EventID, LastReviewed: s.Reviewed, Status: s.Status, Current: s.Current}
	}
	return out
}

type assetDTO struct {
	ID        uuid.UUID `json:"id"`
	State     string    `json:"state"`
	URL       string    `json:"url,omitempty"`
	Width     int       `json:"width,omitempty"`
	Height    int       `json:"height,omitempty"`
	ByteCount int64     `json:"byte_count"`
}

// mediaPath is an address on this app. Who may read it is decided there,
// every time; the provider's own address is never sent to anybody.
func mediaPath(experience, asset uuid.UUID) string {
	return fmt.Sprintf("/api/v1/studio/media/%s/%s", experience, asset)
}

func toAssetDTO(id uuid.UUID, a Asset) assetDTO {
	out := assetDTO{ID: a.ID, State: a.State, Width: a.Width, Height: a.Height, ByteCount: a.Bytes}
	if a.State == AssetReady {
		out.URL = mediaPath(id, a.ID)
	}
	return out
}

type reviewDTO struct {
	Errors      []Issue          `json:"errors"`
	Warnings    []Issue          `json:"warnings"`
	Schedule    []PlannedRelease `json:"normalized_schedule"`
	DiscoveryAt *time.Time       `json:"discovery_at"`
	FinalAt     *time.Time       `json:"final_at"`
}

func toReviewDTO(r Review) reviewDTO {
	out := reviewDTO{Errors: r.Errors, Warnings: r.Warnings, Schedule: r.Plan.Releases}
	if out.Errors == nil {
		out.Errors = []Issue{}
	}
	if out.Warnings == nil {
		out.Warnings = []Issue{}
	}
	if out.Schedule == nil {
		out.Schedule = []PlannedRelease{}
	}
	if !r.Plan.DiscoveryAt.IsZero() {
		out.DiscoveryAt = &r.Plan.DiscoveryAt
	}
	if !r.Plan.FinalAt.IsZero() {
		out.FinalAt = &r.Plan.FinalAt
	}
	return out
}

type versionDTO struct {
	ID        uuid.UUID `json:"id"`
	Revision  int64     `json:"revision"`
	Kind      string    `json:"kind"`
	Title     string    `json:"title"`
	CreatedAt time.Time `json:"created_at"`
}

type designSummaryDTO struct {
	ID        uuid.UUID `json:"id"`
	Name      string    `json:"name"`
	Revision  int64     `json:"revision"`
	Kind      string    `json:"kind"`
	UpdatedAt time.Time `json:"updated_at"`
}

type designDTO struct {
	ID       uuid.UUID `json:"id"`
	Name     string    `json:"name"`
	Revision int64     `json:"revision"`
	Design   Design    `json:"design"`
}

// --- the recipient's ---

type countdownDTO struct {
	EventDate string    `json:"event_date"`
	Timezone  string    `json:"timezone"`
	EndsAt    time.Time `json:"ends_at"`
}

func toCountdownDTO(c *Countdown) *countdownDTO {
	if c == nil {
		return nil
	}
	return &countdownDTO{EventDate: c.EventDate, Timezone: c.Timezone, EndsAt: c.EndsAt.UTC()}
}

type receivedSummaryDTO struct {
	ID          uuid.UUID     `json:"id"`
	Stage       Stage         `json:"stage"`
	TeaserTitle string        `json:"teaser_title,omitempty"`
	Countdown   *countdownDTO `json:"countdown,omitempty"`
	LatestLabel string        `json:"latest_label,omitempty"`
	LatestAt    *time.Time    `json:"latest_at,omitempty"`
	Unopened    int           `json:"unopened"`
}

func toReceivedSummaryDTO(s ReceivedSummary) receivedSummaryDTO {
	return receivedSummaryDTO{ID: s.ID, Stage: s.Stage, TeaserTitle: s.TeaserTitle, Countdown: toCountdownDTO(s.Countdown),
		LatestLabel: s.LatestLabel, LatestAt: utc(s.LatestAt), Unopened: s.Unopened}
}

type readerAssetDTO struct {
	ID     uuid.UUID `json:"id"`
	Kind   string    `json:"kind"`
	URL    string    `json:"url"`
	Width  int       `json:"width"`
	Height int       `json:"height"`
}

type chapterDTO struct {
	ID                  uuid.UUID        `json:"id"`
	OpensAt             time.Time        `json:"opens_at"`
	Label               string           `json:"label"`
	Theme               Theme            `json:"theme"`
	PresentationVersion int              `json:"presentation_version"`
	Scenes              []Scene          `json:"scenes"`
	Blocks              []Block          `json:"blocks"`
	Assets              []readerAssetDTO `json:"assets"`
	Opened              bool             `json:"opened"`
	Reaction            string           `json:"reaction,omitempty"`
}

type readerDTO struct {
	ID          uuid.UUID     `json:"id"`
	ServerNow   time.Time     `json:"server_now"`
	Stage       Stage         `json:"stage"`
	TeaserTitle string        `json:"teaser_title,omitempty"`
	Countdown   *countdownDTO `json:"countdown,omitempty"`
	Chapters    []chapterDTO  `json:"chapters"`
}

func toReaderDTO(r Received, now time.Time) readerDTO {
	out := readerDTO{ID: r.ID, ServerNow: now, Stage: r.Stage, TeaserTitle: r.TeaserTitle,
		Countdown: toCountdownDTO(r.Countdown), Chapters: make([]chapterDTO, 0, len(r.Chapters))}
	for _, c := range r.Chapters {
		d := chapterDTO{ID: c.ID, OpensAt: c.OpensAt, Label: c.Label, Theme: c.Theme, PresentationVersion: c.PresentationVersion,
			Scenes: c.Scenes, Blocks: c.Blocks, Assets: []readerAssetDTO{}, Opened: c.Opened, Reaction: c.Reaction}
		for _, a := range c.Assets {
			d.Assets = append(d.Assets, readerAssetDTO{ID: a.ID, Kind: "image", URL: mediaPath(r.ID, a.ID), Width: a.Width, Height: a.Height})
		}
		out.Chapters = append(out.Chapters, d)
	}
	return out
}

// --- lists ---

type pageDTO[T any] struct {
	Items      []T    `json:"items"`
	NextCursor string `json:"next_cursor,omitempty"`
}

// page trims the one row read past the end, which is how it knows there is more.
func page[S, T any](rows []S, limit int, to func(S) T, at func(S) Cursor) pageDTO[T] {
	out := pageDTO[T]{Items: []T{}}
	if len(rows) > limit {
		rows = rows[:limit]
		out.NextCursor = at(rows[limit-1]).encode()
	}
	for _, r := range rows {
		out.Items = append(out.Items, to(r))
	}
	return out
}

func (c Cursor) encode() string {
	return base64.RawURLEncoding.EncodeToString([]byte(c.At.UTC().Format(time.RFC3339Nano) + "|" + c.ID.String()))
}

func parseCursor(s string) (*Cursor, error) {
	if s == "" {
		return nil, nil
	}
	raw, err := base64.RawURLEncoding.DecodeString(s)
	at, id, ok := strings.Cut(string(raw), "|")
	if err != nil || !ok {
		return nil, invalidDocument("cursor", "Start from the beginning of the list.")
	}
	when, err1 := time.Parse(time.RFC3339Nano, at)
	which, err2 := uuid.Parse(id)
	if err1 != nil || err2 != nil {
		return nil, invalidDocument("cursor", "Start from the beginning of the list.")
	}
	return &Cursor{At: when, ID: which}, nil
}
