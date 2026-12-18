package prayers

import (
	"fmt"
	"regexp"
	"strings"
	"time"
	"unicode/utf8"

	"github.com/falola13/amorae/apps/api/internal/platform/apperr"
)

// Prayer suggestions: on the screen where the week's prayers are written, the
// app can draft a handful of points from what the couple has already shared.
// They are only ever offered; the person ticks the ones they want and adds
// them as ordinary points.

const (
	// SuggestionsPerDay is how many times a couple can ask in one of their
	// days. Generous enough to keep trying "something different", small enough
	// that nobody can run up the model's bill by accident.
	SuggestionsPerDay = 12
	// suggestionKind names the allowance in ai_usage.
	suggestionKind = "prayer_suggestions"

	minSuggested = 3
	maxSuggested = 5

	maxSuggestedTitle     = 80
	maxSuggestedText      = 300
	maxSuggestedScripture = 60
	maxSuggestionAsk      = 200
)

var (
	// No key in production, so there is no model to ask.
	ErrSuggestionsUnavailable = apperr.Conflict("suggestions_unavailable", "Suggestions aren’t available right now.")
	// The model answered twice and neither answer could be used.
	ErrSuggestionsFailed = apperr.Conflict("suggestions_failed", "Couldn’t think of any just now. Try again in a moment.")
)

// errSuggestionsToday is the day's allowance spent. It is a rate-limit error
// with its own words, so the screen can say what happened rather than "too
// many attempts"; retryAfter is the time until their day turns over.
func errSuggestionsToday(retryAfter time.Duration) *apperr.Error {
	e := apperr.RateLimited(retryAfter)
	e.Code = "suggestions_limit"
	e.Message = "That’s all the suggestions for today. Try again tomorrow."
	return e
}

// PointIdea is one suggested prayer point, in the shape the screen shows.
type PointIdea struct {
	Title string `json:"title"`
	// One or two sentences written as a prayer.
	Text string `json:"text"`
	// A reference such as "Philippians 4:6-7", never the verse itself: the
	// editor looks the words up, so the model is never trusted to quote.
	Scripture string `json:"scripture"`
}

// A reference looks like "Psalm 23:1", "1 Corinthians 13:4-7" or "Song of
// Solomon 2:4". Anything else a model might put there (a quoted verse, a
// whole chapter, a vague "Proverbs") is dropped rather than shown.
var scriptureRef = regexp.MustCompile(`^(?:[1-3] )?[A-Z][A-Za-z]+(?: [A-Za-z]+){0,3} \d{1,3}:\d{1,3}(?:-\d{1,3})?$`)

// cleanScripture returns the reference if it is one, and "" otherwise.
func cleanScripture(s string) string {
	s = strings.NewReplacer("–", "-", "—", "-").Replace(strings.TrimSpace(s))
	if utf8.RuneCountInString(s) > maxSuggestedScripture || !scriptureRef.MatchString(s) {
		return ""
	}
	return s
}

// ValidateSuggestionAsk bounds the person's own words ("shorter", "about
// Ben's interview"). Empty is fine: it means "just suggest".
func ValidateSuggestionAsk(request string) (string, error) {
	request = strings.TrimSpace(request)
	if utf8.RuneCountInString(request) > maxSuggestionAsk {
		return "", apperr.Validation(map[string]string{
			"request": fmt.Sprintf("Keep it under %d characters.", maxSuggestionAsk),
		})
	}
	return request, nil
}

// ValidatePointIdeas holds a model's answer to the same limits as a point the
// person writes, plus the count a screen is built for. A bad scripture is
// blanked, not refused: the point is still good without it.
func ValidatePointIdeas(in []PointIdea) ([]PointIdea, error) {
	if len(in) < minSuggested || len(in) > maxSuggested {
		return nil, fmt.Errorf("points: give between %d and %d points, not %d.", minSuggested, maxSuggested, len(in))
	}
	out := make([]PointIdea, 0, len(in))
	for i, p := range in {
		p.Title = strings.TrimSpace(p.Title)
		p.Text = strings.TrimSpace(p.Text)
		switch n := utf8.RuneCountInString(p.Title); {
		case n == 0:
			return nil, fmt.Errorf("points.%d.title: every point needs a title.", i)
		case n > maxSuggestedTitle:
			return nil, fmt.Errorf("points.%d.title: at most %d characters.", i, maxSuggestedTitle)
		}
		if utf8.RuneCountInString(p.Text) > maxSuggestedText {
			return nil, fmt.Errorf("points.%d.text: at most %d characters.", i, maxSuggestedText)
		}
		p.Scripture = cleanScripture(p.Scripture)
		out = append(out, p)
	}
	return out, nil
}

// Season is the part of the church year a day falls in, or "" for ordinary
// time. Simple and Western: Advent from four Sundays before Christmas,
// Christmastide to 5 January, Lent from Ash Wednesday, Holy Week from Palm
// Sunday, and Eastertide to Pentecost.
func Season(day time.Time) string {
	y, m, d := day.Date()
	day = time.Date(y, m, d, 0, 0, 0, 0, time.UTC)
	at := func(m time.Month, d int) time.Time { return time.Date(y, m, d, 0, 0, 0, 0, time.UTC) }

	easter := easterSunday(y)
	switch {
	case !day.Before(easter.AddDate(0, 0, -7)) && day.Before(easter):
		return "Holy Week"
	case !day.Before(easter.AddDate(0, 0, -46)) && day.Before(easter):
		return "Lent"
	case !day.Before(easter) && day.Before(easter.AddDate(0, 0, 50)):
		return "Eastertide"
	case day.Before(at(time.January, 6)):
		return "Christmastide"
	}
	christmas := at(time.December, 25)
	if !day.Before(christmas) {
		return "Christmastide"
	}
	// The Sunday before Christmas is the fourth of Advent; the first is three
	// weeks earlier.
	back := int(christmas.Weekday())
	if back == 0 {
		back = 7
	}
	if !day.Before(christmas.AddDate(0, 0, -back-21)) {
		return "Advent"
	}
	return ""
}

// easterSunday is the date of Easter in the Western church (the anonymous
// Gregorian algorithm), as a date-only time.
func easterSunday(y int) time.Time {
	a := y % 19
	b, c := y/100, y%100
	d, e := b/4, b%4
	f := (b + 8) / 25
	g := (b - f + 1) / 3
	h := (19*a + b - d - g + 15) % 30
	i, k := c/4, c%4
	l := (32 + 2*e + 2*i - h - k) % 7
	m := (a + 11*h + 22*l) / 451
	month := (h + l - 7*m + 114) / 31
	dayOfMonth := (h+l-7*m+114)%31 + 1
	return time.Date(y, time.Month(month), dayOfMonth, 0, 0, 0, 0, time.UTC)
}
