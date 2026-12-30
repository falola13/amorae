// Package yearbook is "Our year": one calendar year of a couple, gathered
// from what the two of them wrote and did.
//
// Every word shown as theirs is one they typed. Nothing here writes a
// sentence about them: the counts are counted, and the lines are chosen from
// their own, by key. A model, when there is one, only does the choosing.
//
// Only what both of them can already read is gathered: a question both
// answered, notes, the journal, answered prayers, memories. Letters, birthday
// surprises and wishes are sealed elsewhere and are never read here.
package yearbook

import (
	"sort"
	"strings"
	"time"
	"unicode/utf8"

	"github.com/google/uuid"

	"github.com/falola13/amorae/apps/api/internal/platform/apperr"
)

// ErrNotOpen is the answer for a year that has not reached its last week,
// one before the couple began, or one with nothing in it. One code for all
// three: the web shows nothing either way.
var ErrNotOpen = apperr.NotFound("not_available", "That year is not ready yet.")

// A year opens on 26 December, its last week, and stays open afterwards.
const (
	opensMonth = time.December
	opensDay   = 26
)

// How many of each kind of line a book shows.
const (
	ShownQuestions = 3
	ShownNotes     = 4
	ShownJournal   = 2
	ShownAnswered  = 4
	ShownPhotos    = 12
)

// Latest is the newest year that is open on `today` (a couple-local date).
func Latest(today time.Time) int {
	if today.Month() == opensMonth && today.Day() >= opensDay {
		return today.Year()
	}
	return today.Year() - 1
}

// Counts is the year in numbers.
type Counts struct {
	// Prayer points marked prayed, by either of them.
	Prayed      int
	PrayerWeeks int
	Answered    int
	// "Pray for me today" requests the other one prayed for.
	Requests int
	// Daily questions both of them answered.
	Questions int
	// Guesses at the other's answer judged spot on, both of theirs together.
	SpotOn     int
	Memories   int
	Plans      int
	Challenges int
	Notes      int
	Journal    int
	Goals      int
	// Calendar days with anything on them.
	Days int
}

// Any reports whether there is a year to show at all.
func (c Counts) Any() bool {
	return c.Prayed+c.Answered+c.Requests+c.Questions+c.Memories+c.Plans+
		c.Challenges+c.Notes+c.Journal+c.Goals > 0
}

// Month is the month they showed up on the most days.
type Month struct {
	// "YYYY-MM".
	Month string
	Days  int
}

// First is the earliest thing kept in the year.
type First struct {
	// question · memory · plan · prayer · note · journal.
	Type  string
	Title string
	Date  time.Time
}

type Answer struct {
	AuthorID uuid.UUID
	Text     string
}

// Question is one day's question with both of their answers.
type Question struct {
	AskedOn  time.Time
	Question string
	Answers  [2]Answer
}

// Note is an appreciation one of them wrote to the other.
type Note struct {
	ID     uuid.UUID
	FromID uuid.UUID
	Date   time.Time
	Text   string
}

type Entry struct {
	ID       uuid.UUID
	AuthorID uuid.UUID
	Date     time.Time
	Tag      string
	Text     string
}

type Answered struct {
	ID    uuid.UUID
	Title string
	Note  string
	On    time.Time
}

type Photo struct {
	ID      uuid.UUID
	Title   string
	Date    time.Time
	PhotoID string
	Version time.Time
}

// Summary is one open year, for a list of them.
type Summary struct {
	Year int
	// False while the year is still being written.
	Over bool
}

// Book is one year, as either of them sees it. It is the same for both.
type Book struct {
	Year int
	// Every year open to this couple, newest first.
	Years []int
	// The first and last day of the year.
	From, To time.Time
	// False while the year is still being written.
	Over    bool
	Counts  Counts
	Busiest *Month
	// Every month with a day in it, the fullest first.
	Months    []Month
	First     *First
	Questions []Question
	Answered  []Answered
	Notes     []Note
	Journal   []Entry
	Photos    []Photo
}

// Picks is which lines a book shows. Stored by key, never by text, so a line
// that is later edited shows as edited and one that is deleted is gone.
type Picks struct {
	// "YYYY-MM-DD", the day each question was asked.
	Questions []string    `json:"questions"`
	Notes     []uuid.UUID `json:"notes"`
	Journal   []uuid.UUID `json:"journal"`
}

// Who chose the picks.
const (
	SourceModel = "model"
	SourceRules = "rules"
)

// Kept is a book's picks as stored.
type Kept struct {
	Picks  Picks
	Source string
	// The couple-local day they were chosen on.
	MadeOn time.Time
}

// Fresh reports whether stored picks still stand. While the year is being
// written they are chosen again each day, so December's last days can get
// in. Once it is over they are chosen one last time and kept, so the book
// reads the same every time it is opened. Picks made by the rules are tried
// again on a later day when there is a model to ask.
func (k Kept) Fresh(today, yearEnd time.Time, hasModel bool) bool {
	if k.MadeOn.Equal(today) {
		return true
	}
	if !today.After(yearEnd) || !k.MadeOn.After(yearEnd) {
		return false
	}
	return k.Source == SourceModel || !hasModel
}

// line is one candidate, of any kind, as the choosing sees it.
type line struct {
	key    string
	writer uuid.UUID
	date   time.Time
	// How much there is to read, in characters.
	size int
}

// worth prefers a line long enough to say something and short enough to
// read on one screen.
func worth(size int) int {
	const most = 220
	switch {
	case size < 12:
		return 0
	case size <= most:
		return size
	default:
		w := most - (size-most)/2
		if w < 1 {
			return 1
		}
		return w
	}
}

// spread picks up to n lines across the whole stretch of dates: the year in
// n parts, the line most worth reading from each. The same lines always give
// the same picks.
func spread(lines []line, n int) []line {
	lines = append([]line(nil), lines...)
	sort.SliceStable(lines, func(i, j int) bool {
		if !lines[i].date.Equal(lines[j].date) {
			return lines[i].date.Before(lines[j].date)
		}
		return lines[i].key < lines[j].key
	})
	if n <= 0 || len(lines) == 0 {
		return nil
	}
	if len(lines) <= n {
		return lines
	}
	out := make([]line, 0, n)
	for part := 0; part < n; part++ {
		from, to := part*len(lines)/n, (part+1)*len(lines)/n
		best := lines[from]
		for _, l := range lines[from+1 : to] {
			if worth(l.size) > worth(best.size) {
				best = l
			}
		}
		out = append(out, best)
	}
	return out
}

// choose is the picks for one kind of line: the wanted keys that exist,
// topped up across the year to n, with both writers heard when both wrote.
func choose(all []line, wanted []string, n int) []line {
	byKey := make(map[string]line, len(all))
	for _, l := range all {
		byKey[l.key] = l
	}
	taken := map[string]bool{}
	out := make([]line, 0, n)
	for _, k := range wanted {
		l, ok := byKey[k]
		if !ok || taken[k] || len(out) == n {
			continue
		}
		taken[k] = true
		out = append(out, l)
	}
	if len(out) < n {
		rest := make([]line, 0, len(all))
		for _, l := range all {
			if !taken[l.key] {
				rest = append(rest, l)
			}
		}
		out = append(out, spread(rest, n-len(out))...)
	}
	out = heardBoth(out, all)
	sort.SliceStable(out, func(i, j int) bool { return out[i].date.Before(out[j].date) })
	return out
}

// heardBoth swaps the last pick for the other writer's best line when every
// pick is one person's and the other wrote too. A question has no single
// writer and is left alone.
func heardBoth(picked, all []line) []line {
	if len(picked) < 2 || picked[0].writer == uuid.Nil {
		return picked
	}
	for _, l := range picked[1:] {
		if l.writer != picked[0].writer {
			return picked
		}
	}
	var other *line
	for i, l := range all {
		if l.writer == picked[0].writer {
			continue
		}
		if other == nil || worth(l.size) > worth(other.size) {
			other = &all[i]
		}
	}
	if other == nil {
		return picked
	}
	out := append([]line(nil), picked[:len(picked)-1]...)
	return append(out, *other)
}

func questionKey(q Question) string { return q.AskedOn.Format(time.DateOnly) }

func questionLines(qs []Question) []line {
	out := make([]line, 0, len(qs))
	for _, q := range qs {
		a, b := size(q.Answers[0].Text), size(q.Answers[1].Text)
		// The shorter answer decides: a question is worth showing when
		// both of them said something.
		least := a
		if b < least {
			least = b
		}
		out = append(out, line{key: questionKey(q), date: q.AskedOn, size: least * 2})
	}
	return out
}

func noteLines(ns []Note) []line {
	out := make([]line, 0, len(ns))
	for _, n := range ns {
		out = append(out, line{key: n.ID.String(), writer: n.FromID, date: n.Date, size: size(n.Text)})
	}
	return out
}

func journalLines(es []Entry) []line {
	out := make([]line, 0, len(es))
	for _, e := range es {
		out = append(out, line{key: e.ID.String(), writer: e.AuthorID, date: e.Date, size: size(e.Text)})
	}
	return out
}

func size(text string) int { return utf8.RuneCountInString(strings.TrimSpace(text)) }

// Candidates is everything of the year a line could be chosen from.
type Candidates struct {
	Questions []Question
	Notes     []Note
	Journal   []Entry
}

// Empty reports whether there is nothing to choose from.
func (c Candidates) Empty() bool {
	return len(c.Questions)+len(c.Notes)+len(c.Journal) == 0
}

// Choose settles the picks: what was wanted where it exists, the rest by the
// rules. With nothing wanted it is the rules alone.
func Choose(c Candidates, wanted Picks) Picks {
	out := Picks{Questions: []string{}, Notes: []uuid.UUID{}, Journal: []uuid.UUID{}}
	for _, l := range choose(questionLines(c.Questions), wanted.Questions, ShownQuestions) {
		out.Questions = append(out.Questions, l.key)
	}
	for _, l := range choose(noteLines(c.Notes), keys(wanted.Notes), ShownNotes) {
		out.Notes = append(out.Notes, uuid.MustParse(l.key))
	}
	for _, l := range choose(journalLines(c.Journal), keys(wanted.Journal), ShownJournal) {
		out.Journal = append(out.Journal, uuid.MustParse(l.key))
	}
	return out
}

func keys(ids []uuid.UUID) []string {
	out := make([]string, 0, len(ids))
	for _, id := range ids {
		out = append(out, id.String())
	}
	return out
}

// Picked is the candidates the picks name, in the picks' order. A pick whose
// line no longer exists is passed over.
func Picked(c Candidates, p Picks) Candidates {
	out := Candidates{Questions: []Question{}, Notes: []Note{}, Journal: []Entry{}}
	for _, k := range p.Questions {
		for _, q := range c.Questions {
			if questionKey(q) == k {
				out.Questions = append(out.Questions, q)
				break
			}
		}
	}
	for _, id := range p.Notes {
		for _, n := range c.Notes {
			if n.ID == id {
				out.Notes = append(out.Notes, n)
				break
			}
		}
	}
	for _, id := range p.Journal {
		for _, e := range c.Journal {
			if e.ID == id {
				out.Journal = append(out.Journal, e)
				break
			}
		}
	}
	return out
}

// Across is up to n of the items, evenly through the list, first and last
// kept. For photographs and answered prayers, which need no judging.
func Across[T any](items []T, n int) []T {
	if n <= 0 || len(items) <= n {
		return items
	}
	if n == 1 {
		return items[:1]
	}
	out := make([]T, 0, n)
	for i := 0; i < n; i++ {
		out = append(out, items[i*(len(items)-1)/(n-1)])
	}
	return out
}
