// Package assist turns one line somebody types ("a calm birthday surprise
// with a letter each day") into a form that is already filled in: a surprise
// in Studio, or a plan for the calendar. It saves nothing. What it returns is
// a suggestion the person reads, changes and saves themselves.
package assist

import (
	"fmt"
	"regexp"
	"strings"
	"time"
	"unicode"
	"unicode/utf8"

	"github.com/falola13/amorae/apps/api/internal/platform/apperr"
)

const (
	// PerDay is how many lines one person can send in one of their days.
	PerDay = 5

	maxLine     = 300
	maxTitle    = 80
	maxLocation = 80
	// Further ahead than this is more likely a misreading than a plan.
	maxAhead = 2 * 366 * 24 * time.Hour
)

// What a line can turn into.
const (
	Surprise = "surprise"
	Plan     = "plan"
)

// Custom is the occasion for a surprise that is none of the known ones.
const Custom = "custom"

var (
	ErrOff           = apperr.Conflict("assist_off", "The helper isn’t available right now.")
	ErrNeedsConsent  = apperr.Conflict("assist_consent", "This needs your OK first.")
	ErrNoticeChanged = apperr.Conflict("assist_notice_changed", "This notice has changed. Please read it again.")
	// Covers a slow model and a reply that made no sense: neither is anything
	// the person can put right.
	ErrFailed = apperr.Conflict("assist_failed", "That didn’t work this time.")
)

func errToday(retryAfter time.Duration) *apperr.Error {
	e := apperr.RateLimited(retryAfter)
	e.Code = "assist_limit"
	e.Message = "That’s all the help for today. Try again tomorrow."
	return e
}

// Choice is one thing the model may pick, by its ID.
type Choice struct {
	ID    string
	About string
}

// Occasion is a kind of surprise, with the longer runs of days it offers.
type Occasion struct {
	Choice
	Runs []Choice
}

// Options is everything a suggestion may be built from. Anything a model
// returns that isn't here is thrown away.
type Options struct {
	Occasions []Occasion
	Styles    []Choice
	Cards     Cards
}

// Idea is a filled-in form. Empty fields are for the person to decide.
type Idea struct {
	Kind     string `json:"kind"`
	Title    string `json:"title"`
	Occasion string `json:"occasion"`
	// Run is the longer set of days, or "" for the occasion's usual few.
	Run       string `json:"run"`
	Style     string `json:"style"`
	Date      string `json:"date"`
	StartTime string `json:"start_time"`
	Location  string `json:"location"`
}

var (
	email = regexp.MustCompile(`\S+@\S+`)
	link  = regexp.MustCompile(`(?i)\b(?:https?://|www\.)\S+`)
	// Seven digits or more, however they are spaced: a phone or account
	// number. A date written in figures is shorter, or has a year apart.
	number = regexp.MustCompile(`\+?\d(?:[ ().-]?\d){8,}`)
)

// CleanLine bounds what was typed and takes out what should not leave: both
// people's names, email addresses, links and long numbers. It is a net under
// the advice on the screen, not a promise; a nickname goes straight through.
func CleanLine(text, me, partner string) (string, error) { return clean(text, me, partner, maxLine) }

func clean(text, me, partner string, limit int) (string, error) {
	text = strings.Join(strings.Fields(text), " ")
	if n := utf8.RuneCountInString(text); n == 0 || n > limit {
		return "", apperr.Validation(map[string]string{"text": fmt.Sprintf("Write something, up to %d characters.", limit)})
	}
	text = link.ReplaceAllString(text, "")
	text = email.ReplaceAllString(text, "")
	text = number.ReplaceAllString(text, "")
	text = hideName(text, partner, "my partner")
	text = hideName(text, me, "me")
	text = strings.Join(strings.Fields(text), " ")
	if strings.IndexFunc(text, unicode.IsLetter) < 0 {
		return "", apperr.Validation(map[string]string{"text": "Say a little about what you have in mind."})
	}
	return text, nil
}

// hideName replaces a name, whole and then part by part, with other words.
// Word by word rather than with \b, which only knows English letters.
func hideName(text, name, with string) string {
	parts := map[string]bool{}
	for _, p := range strings.FieldsFunc(strings.ToLower(name), func(r rune) bool { return !inWord(r) }) {
		if utf8.RuneCountInString(p) > 1 {
			parts[p] = true
		}
	}
	var out strings.Builder
	hid := false
	for len(text) > 0 {
		end := strings.IndexFunc(text, func(r rune) bool { return !inWord(r) })
		switch {
		case end < 0:
			end = len(text)
		case end == 0:
			_, size := utf8.DecodeRuneInString(text)
			out.WriteString(text[:size])
			text = text[size:]
			continue
		}
		word := text[:end]
		text = text[end:]
		if !parts[strings.ToLower(word)] {
			out.WriteString(word)
			hid = false
			continue
		}
		// "Ada Obi" is one person, so says "my partner" once.
		if !hid {
			out.WriteString(with)
		}
		hid = true
	}
	return out.String()
}

func inWord(r rune) bool { return unicode.IsLetter(r) || unicode.IsMark(r) || unicode.IsDigit(r) }

// Check holds a model's answer to what the forms accept. A field that can't
// be used is emptied, because the rest is still worth having; only an answer
// that is neither kind of thing is refused.
func (o Options) Check(in Idea, today time.Time) (Idea, bool) {
	out := Idea{Kind: in.Kind, Title: plain(in.Title, maxTitle)}
	if d, err := time.Parse(time.DateOnly, in.Date); err == nil && !d.Before(today) && d.Sub(today) <= maxAhead {
		out.Date = in.Date
	}
	if t, err := time.Parse("15:04", in.StartTime); err == nil {
		out.StartTime = t.Format("15:04")
	}
	switch in.Kind {
	case Plan:
		out.Location = plain(in.Location, maxLocation)
		return out, out.Title != ""
	case Surprise:
		out.Occasion = Custom
		for _, occ := range o.Occasions {
			if occ.ID != in.Occasion {
				continue
			}
			out.Occasion = occ.ID
			out.Run = pick(occ.Runs, in.Run)
		}
		out.Style = pick(o.Styles, in.Style)
		return out, true
	}
	return Idea{}, false
}

func pick(from []Choice, id string) string {
	for _, c := range from {
		if c.ID == id {
			return id
		}
	}
	return ""
}

// plain is one line of ordinary text, or "" when it is too long to be one.
func plain(s string, limit int) string {
	s = strings.Join(strings.FieldsFunc(s, func(r rune) bool {
		return unicode.IsSpace(r) || unicode.IsControl(r)
	}), " ")
	if utf8.RuneCountInString(s) > limit {
		return ""
	}
	return s
}
