package studio

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"time"

	"github.com/google/uuid"

	"github.com/falola13/amorae/apps/api/internal/platform/apperr"
)

// Anchor is the only thing Studio takes from a calendar event.
type Anchor struct {
	Date      string `json:"date"`
	StartTime string `json:"start_time,omitempty"`
	Timezone  string `json:"timezone"`
}

// EventSource reads one event's date, for somebody allowed to read the event.
// It cannot write to one: nothing in Studio can.
type EventSource interface {
	ReadAnchor(ctx context.Context, viewerID, eventID uuid.UUID) (Anchor, error)
}

// Link is the event an experience borrowed its date from. EventID is nil once
// the event has been deleted.
type Link struct {
	EventID    *uuid.UUID
	Reviewed   Anchor
	ReviewedAt time.Time
}

const (
	linkUseEventTime = "use_event_time"
	linkKeepSchedule = "keep_schedule"
)

// LinkRequest is a link as the creator reviewed it.
type LinkRequest struct {
	EventID  uuid.UUID `json:"event_id"`
	Reviewed Anchor    `json:"reviewed_anchor"`
	Mode     string    `json:"mode"`
}

// SourceStatus is how the event stands against what was reviewed.
type SourceStatus string

const (
	SourceCurrent     SourceStatus = "current"
	SourceChanged     SourceStatus = "changed"
	SourceRemoved     SourceStatus = "removed"
	SourceUnavailable SourceStatus = "unavailable"
)

type Source struct {
	EventID  *uuid.UUID
	Reviewed Anchor
	Status   SourceStatus
	// The event as it is now, when that is different.
	Current *Anchor
}

// source compares a link with the event today. Trouble reading the event is a
// status and not an error: it must never stand between somebody and their draft.
func (s *Service) source(ctx context.Context, viewerID uuid.UUID, l *Link) *Source {
	if l == nil {
		return nil
	}
	out := &Source{EventID: l.EventID, Reviewed: l.Reviewed, Status: SourceRemoved}
	if l.EventID == nil {
		return out
	}
	now, err := s.events.ReadAnchor(ctx, viewerID, *l.EventID)
	switch {
	case isNotFound(err):
	case err != nil:
		out.Status = SourceUnavailable
	case now != l.Reviewed:
		out.Status, out.Current = SourceChanged, &now
	default:
		out.Status = SourceCurrent
	}
	return out
}

// checkAnchor reads the event again and refuses a review that is out of date.
func (s *Service) checkAnchor(ctx context.Context, viewerID uuid.UUID, req LinkRequest) (Anchor, error) {
	now, err := s.events.ReadAnchor(ctx, viewerID, req.EventID)
	if isNotFound(err) {
		return Anchor{}, ErrNotFound
	}
	if err != nil {
		return Anchor{}, err
	}
	if req.Mode != linkUseEventTime && req.Mode != linkKeepSchedule {
		return Anchor{}, invalidDocument("mode", "Choose whether to use the event’s time.")
	}
	if now != req.Reviewed {
		return Anchor{}, ErrSourceChanged
	}
	return now, nil
}

// agrees is whether a document's finale is the event's own moment.
func (a Anchor) agrees(d Document) bool {
	return d.EventDate == a.Date && d.Timezone == a.Timezone && (a.StartTime == "" || a.StartTime == d.FinalLocalTime)
}

// onlyRebased is whether proposed is stored moved to the event's date and
// changed in no other way. Which of a repeated hour is meant may differ.
func onlyRebased(stored, proposed Document, a Anchor) bool {
	if !a.agrees(proposed) {
		return false
	}
	want := rebase(stored, a.Date, a.Timezone, proposed.FinalLocalTime)
	got := rebase(proposed, proposed.EventDate, proposed.Timezone, proposed.FinalLocalTime) // clears the offsets
	x, _ := json.Marshal(want)
	y, _ := json.Marshal(got)
	return bytes.Equal(x, y)
}

func isNotFound(err error) bool {
	var e *apperr.Error
	return errors.As(err, &e) && e.Kind == apperr.KindNotFound
}
