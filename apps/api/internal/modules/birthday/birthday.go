// Package birthday owns each partner's birthday as a day of its own: when the
// next one is, the letter the other writes for it, and the year behind it.
//
// As with the anniversary, the one rule that matters is the seal: the birthday
// person is never sent the letter's text until the couple's own calendar
// reaches the day. It is withheld here, not hidden by the client.
package birthday

import (
	"fmt"
	"strings"
	"time"
	"unicode/utf8"

	"github.com/google/uuid"

	"github.com/falola13/amorae/apps/api/internal/modules/anniversary"
	"github.com/falola13/amorae/apps/api/internal/platform/apperr"
)

// WriteAhead is how many days before the day a letter can be started, the
// same two weeks as the anniversary's.
const WriteAhead = anniversary.WriteAhead

const maxLetterRunes = 6000

// ErrLetterOpen is the day having started: what they can read no longer changes.
var ErrLetterOpen = apperr.Conflict("letter_open", "It has opened now. It’s theirs.")

// errNoBirthday says whose birthday is missing, when there is somebody to name.
func errNoBirthday(firstName string) error {
	if firstName == "" {
		return apperr.NotFound("no_birthday", "There’s nobody to write to yet.")
	}
	return apperr.NotFound("no_birthday", "Add "+firstName+"’s birthday first.")
}

func errTooEarly(from time.Time) error {
	return apperr.Conflict("too_early", fmt.Sprintf("You can write it from %s.", from.Format("2 January")))
}

// Person is one of the couple, with the birthday on their profile if they
// have saved one (month and day together; the year is optional).
type Person struct {
	ID          uuid.UUID
	DisplayName string
	Month, Day  *int
	Year        *int
}

// FirstName is how the day addresses them.
func (p Person) FirstName() string {
	if parts := strings.Fields(p.DisplayName); len(parts) > 0 {
		return parts[0]
	}
	return ""
}

// Occasion is the birthday being looked forward to, or today's.
type Occasion struct {
	// The day, as a calendar date (midnight UTC, the convention for DATE here).
	On time.Time
	// Days from today; 0 on the day itself.
	DaysUntil int
	// The age they reach on On; nil when the year isn't known.
	Turning *int
	// The birthday before this one, where the year it closes begins.
	Previous time.Time
}

// WritableFrom is the first day a letter for this birthday can be written.
func (o Occasion) WritableFrom() time.Time { return o.On.AddDate(0, 0, -WriteAhead) }

// Next is their birthday on or after today (a calendar date). False when they
// haven't saved one. Feb 29 falls on Feb 28 in a short year.
func Next(p Person, today time.Time) (Occasion, bool) {
	if p.Month == nil || p.Day == nil {
		return Occasion{}, false
	}
	month, day := time.Month(*p.Month), *p.Day
	on := anniversary.DayIn(today.Year(), month, day)
	if on.Before(today) {
		on = anniversary.DayIn(today.Year()+1, month, day)
	}
	o := Occasion{
		On:        on,
		DaysUntil: int(on.Sub(today).Hours() / 24),
		Previous:  anniversary.DayIn(on.Year()-1, month, day),
	}
	if p.Year != nil && on.Year() > *p.Year {
		age := on.Year() - *p.Year
		o.Turning = &age
	}
	return o, true
}

// Letter is one person's letter for one of the other's birthdays.
type Letter struct {
	ID          uuid.UUID
	CoupleID    uuid.UUID
	AuthorID    uuid.UUID
	RecipientID uuid.UUID
	OpensOn     time.Time
	Text        string
	UpdatedAt   time.Time
}

// Open reports whether the letter may be read by the person it is for.
func (l Letter) Open(today time.Time) bool { return !l.OpensOn.After(today) }

// ValidateLetter trims and bounds a letter.
func ValidateLetter(text string) (string, error) {
	text = strings.TrimSpace(text)
	switch {
	case text == "":
		return "", apperr.Validation(map[string]string{"text": "Write a little before you keep it."})
	case utf8.RuneCountInString(text) > maxLetterRunes:
		return "", apperr.Validation(map[string]string{
			"text": fmt.Sprintf("Keep it under %d characters.", maxLetterRunes),
		})
	}
	return text, nil
}
