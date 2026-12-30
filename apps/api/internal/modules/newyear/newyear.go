// Package newyear is the letter each of them writes the other for a new
// year: written in the old year's last days, opened on 1 January.
//
// The seal is the anniversary's: a letter's text is never sent to the other
// partner until the couple's own calendar reaches the day. Not hidden by the
// client, withheld by the server.
package newyear

import (
	"time"

	"github.com/google/uuid"

	"github.com/falola13/amorae/apps/api/internal/platform/apperr"
)

// Letters are written from 26 December, the day the year's book opens, and
// can still be written or put right until 14 January, for whoever was late.
const (
	writeFromDay = 26
	writeToDay   = 14
)

// ErrNotNow answers a letter written outside those days.
var ErrNotNow = apperr.Conflict("not_now", "New Year letters are written from 26 December to 14 January.")

// Season is the new year being written for, or just begun.
type Season struct {
	// The year the letters are for.
	Year int
	// 1 January of it, as a calendar date (midnight UTC, the convention for DATE here).
	OpensOn time.Time
	// The last day a letter can be written or changed.
	Until time.Time
	// Days from today to OpensOn; 0 once they are open.
	DaysUntil int
}

// Current is the season `today` (a couple-local date) falls in. False for
// most of the year: there is nothing to write then.
func Current(today time.Time) (Season, bool) {
	year := today.Year()
	switch {
	case today.Month() == time.December && today.Day() >= writeFromDay:
		year++
	case today.Month() == time.January && today.Day() <= writeToDay:
	default:
		return Season{}, false
	}
	s := Season{
		Year:    year,
		OpensOn: time.Date(year, time.January, 1, 0, 0, 0, 0, time.UTC),
		Until:   time.Date(year, time.January, writeToDay, 0, 0, 0, 0, time.UTC),
	}
	if left := s.OpensOn.Sub(calendar(today)); left > 0 {
		s.DaysUntil = int(left.Hours() / 24)
	}
	return s, true
}

func calendar(t time.Time) time.Time {
	return time.Date(t.Year(), t.Month(), t.Day(), 0, 0, 0, 0, time.UTC)
}

// Letter is one person's letter for one new year.
type Letter struct {
	ID        uuid.UUID
	CoupleID  uuid.UUID
	AuthorID  uuid.UUID
	OpensOn   time.Time
	Text      string
	UpdatedAt time.Time
}

// Open reports whether the letter may be read by the person it is for.
func (l Letter) Open(today time.Time) bool { return !l.OpensOn.After(calendar(today)) }

// View is the new year's letters as one person sees them.
type View struct {
	// nil outside the days letters are written in.
	Season *Season
	// Theirs is the other partner's letter for this season, and only once
	// it is open. TheirsSealed says one is waiting without saying what.
	Mine         *Letter
	Theirs       *Letter
	TheirsSealed bool
	// Letters from new years already gone, both of theirs, all open.
	Past []Letter
}

// assemble is where the seal is kept: a letter from the other partner is
// only ever placed in the view once it is open.
func assemble(userID uuid.UUID, season *Season, today time.Time, letters []Letter) View {
	v := View{Season: season, Past: []Letter{}}
	for _, l := range letters {
		l := l
		current := season != nil && l.OpensOn.Equal(season.OpensOn)
		switch {
		case current && l.AuthorID == userID:
			v.Mine = &l
		case current && l.Open(today):
			v.Theirs = &l
		case current:
			v.TheirsSealed = true
		case l.Open(today):
			v.Past = append(v.Past, l)
		}
	}
	return v
}
