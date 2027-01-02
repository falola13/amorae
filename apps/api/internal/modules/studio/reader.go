package studio

import (
	"time"

	"github.com/google/uuid"
)

// Stage is where the recipient is in it.
type Stage string

const (
	StageCountdown Stage = "countdown"
	StageActive    Stage = "active"
	StageFinal     Stage = "final"
	StageArchived  Stage = "archived"
)

// finalLasts is how long a finished experience stays the thing of the moment
// before it is something kept.
const finalLasts = 48 * time.Hour

// Received is an experience as its recipient may know it. It is loaded by
// queries that select only what is due, and has no field for anything else.
type Received struct {
	ID          uuid.UUID
	Stage       Stage
	TeaserTitle string
	// Nil unless the creator chose to show one, and only until it ends.
	Countdown *Countdown
	// Oldest first.
	Chapters []Chapter
}

type Countdown struct {
	EventDate string
	Timezone  string
	EndsAt    time.Time
}

type Chapter struct {
	Snapshot
	Assets []Asset
	// Theirs: whether they have opened it, and what they left.
	Opened   bool
	Reaction string
}

// ReceivedSummary is one in the recipient's list.
type ReceivedSummary struct {
	ID          uuid.UUID
	Stage       Stage
	TeaserTitle string
	Countdown   *Countdown
	// The newest chapter to open, if one has.
	LatestLabel string
	LatestAt    *time.Time
	// Chapters open to them that they have not opened.
	Unopened int
	Ordered  time.Time
}

// shell is what was published about the whole, as the reader's query reads it.
type shell struct {
	id          uuid.UUID
	cancelled   bool
	countdown   bool
	teaser      string
	eventDate   string
	timezone    string
	finalAt     time.Time
	discoveryAt time.Time
	hasDue      bool
}

func (s shell) stage(now time.Time) Stage {
	switch {
	case s.cancelled || !now.Before(s.finalAt.Add(finalLasts)):
		return StageArchived
	case !now.Before(s.finalAt):
		return StageFinal
	case s.hasDue:
		return StageActive
	}
	return StageCountdown
}

func (s shell) clock(now time.Time) *Countdown {
	if !s.countdown || s.cancelled || !now.Before(s.finalAt) {
		return nil
	}
	return &Countdown{EventDate: s.eventDate, Timezone: s.timezone, EndsAt: s.finalAt}
}

// title is the approved teaser, and only when a countdown was approved.
func (s shell) title() string {
	if !s.countdown {
		return ""
	}
	return s.teaser
}
