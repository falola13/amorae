package birthday

import (
	"fmt"
	"strings"
	"time"
	"unicode/utf8"

	"github.com/google/uuid"

	"github.com/falola13/amorae/apps/api/internal/platform/apperr"
)

// The birthday week: notes, moments and reasons, written by the partner and
// sealed until each one's own moment. As with the letter, the recipient is
// never sent the text of a sealed one; it is withheld here.
const (
	KindNote   = "note"
	KindMoment = "moment"
	KindReason = "reason"
)

const (
	// NoteDays is how many mornings before the day can hold a note.
	NoteDays = 7
	// noteHour is when a morning's note opens, couple-local.
	noteHour = 7

	maxMoments     = 8
	maxReasons     = 60
	maxNoteRunes   = 600
	maxReasonRunes = 280
)

var (
	ErrSurpriseNotFound = apperr.NotFound("not_found", "We couldn’t find that one.")
	ErrAlreadyOpen      = apperr.Conflict("already_open", "This one has opened. It’s theirs now.")
	ErrDateTaken        = apperr.Conflict("date_taken", "There’s already a note for that morning.")

	errBadDate  = apperr.Invalid("bad_date", "Pick one of the mornings still to come in the week before.")
	errBadTime  = apperr.Invalid("bad_time", "Pick a time like 19:00.")
	errPastTime = apperr.Invalid("bad_time", "Pick a time that is still ahead.")
	errOffHours = apperr.Invalid("bad_time", "Pick a time between 7 am and 11 pm.")

	errMomentLimit = apperr.Conflict("limit_reached", fmt.Sprintf("You’ve planned all %d moments.", maxMoments))
	errReasonLimit = apperr.Conflict("limit_reached", fmt.Sprintf("You’ve written all %d reasons.", maxReasons))
)

// Surprise is one sealed thing for one birthday.
type Surprise struct {
	ID          uuid.UUID
	CoupleID    uuid.UUID
	AuthorID    uuid.UUID
	RecipientID uuid.UUID
	// The birthday it belongs to, a calendar date.
	Birthday time.Time
	Kind     string
	OpensAt  time.Time
	Text     string
	OpenedAt *time.Time

	UpdatedAt time.Time
}

// Open reports whether its moment has come.
func (s Surprise) Open(now time.Time) bool { return !s.OpensAt.After(now) }

// Draft is what a writer sends: On is a note's date, At a moment's time.
type Draft struct {
	Kind string
	Text string
	On   *string
	At   *string
}

func validateSurprise(kind, text string) (string, error) {
	limit := maxNoteRunes
	switch kind {
	case KindNote, KindMoment:
	case KindReason:
		limit = maxReasonRunes
	default:
		return "", apperr.Validation(map[string]string{"kind": "Choose a note, a moment or a reason."})
	}
	text = strings.TrimSpace(text)
	switch {
	case text == "":
		return "", apperr.Validation(map[string]string{"text": "Write a little before you keep it."})
	case utf8.RuneCountInString(text) > limit:
		return "", apperr.Validation(map[string]string{
			"text": fmt.Sprintf("Keep it under %d characters.", limit),
		})
	}
	return text, nil
}

// clockOn is the instant the wall clock in zone reads hour:minute on a
// calendar date.
func clockOn(date time.Time, hour, minute int, zone *time.Location) time.Time {
	return time.Date(date.Year(), date.Month(), date.Day(), hour, minute, 0, 0, zone).UTC()
}

// noteOpensAt reads a note's date: one of the NoteDays before the birthday
// whose morning is still ahead.
func noteOpensAt(on *string, birthday, now time.Time, zone *time.Location) (time.Time, error) {
	if on == nil {
		return time.Time{}, errBadDate
	}
	date, err := time.Parse(time.DateOnly, *on)
	if err != nil || date.Before(birthday.AddDate(0, 0, -NoteDays)) || !date.Before(birthday) {
		return time.Time{}, errBadDate
	}
	at := clockOn(date, noteHour, 0, zone)
	if !at.After(now) {
		return time.Time{}, errBadDate
	}
	return at, nil
}

// momentOpensAt reads a moment's HH:MM on the birthday, still ahead.
func momentOpensAt(hhmm *string, birthday, now time.Time, zone *time.Location) (time.Time, error) {
	if hhmm == nil || len(*hhmm) != 5 {
		return time.Time{}, errBadTime
	}
	clock, err := time.Parse("15:04", *hhmm)
	if err != nil {
		return time.Time{}, errBadTime
	}
	// Pushes go out between 07:00 and 22:55, so a moment outside that
	// window would open in silence.
	if mins := clock.Hour()*60 + clock.Minute(); mins < 7*60 || mins > 22*60+55 {
		return time.Time{}, errOffHours
	}
	at := clockOn(birthday, clock.Hour(), clock.Minute(), zone)
	if !at.After(now) {
		return time.Time{}, errPastTime
	}
	return at, nil
}

// openNoteDates is the mornings still free for a new note.
func openNoteDates(birthday, now time.Time, zone *time.Location, mine []Surprise) []time.Time {
	taken := map[int64]bool{}
	for _, s := range mine {
		if s.Kind == KindNote {
			taken[s.OpensAt.Unix()] = true
		}
	}
	out := []time.Time{}
	for n := NoteDays; n >= 1; n-- {
		date := birthday.AddDate(0, 0, -n)
		at := clockOn(date, noteHour, 0, zone)
		if at.After(now) && !taken[at.Unix()] {
			out = append(out, date)
		}
	}
	return out
}
