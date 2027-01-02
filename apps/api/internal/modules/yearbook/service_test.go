package yearbook_test

import (
	"context"
	"errors"
	"io"
	"log/slog"
	"strings"
	"testing"
	"time"

	"github.com/google/uuid"

	"github.com/falola13/amorae/apps/api/internal/modules/yearbook"
	"github.com/falola13/amorae/apps/api/internal/platform/ai"
	"github.com/falola13/amorae/apps/api/internal/platform/apperr"
	"github.com/falola13/amorae/apps/api/internal/platform/database"
	"github.com/falola13/amorae/apps/api/internal/platform/database/dbtest"
)

type fixedCouple struct{ coupleID uuid.UUID }

func (f fixedCouple) CoupleFor(context.Context, uuid.UUID) (uuid.UUID, error) { return f.coupleID, nil }

// album gives every photograph an address that names it.
type album struct{}

func (album) Sized(publicID string, _ int64, width int) (string, error) {
	return "https://photos.example/" + publicID, nil
}

// model answers with a fixed reply and remembers what it was shown.
type model struct {
	reply string
	err   error
	asked []string
}

func (m *model) JSON(_ context.Context, messages []ai.Message, _ float64) (string, error) {
	m.asked = append(m.asked, messages[len(messages)-1].Content)
	return m.reply, m.err
}

func quiet() *slog.Logger { return slog.New(slog.NewTextHandler(io.Discard, nil)) }

func on(year int, month time.Month, d int) time.Time {
	return time.Date(year, month, d, 0, 0, 0, 0, time.UTC)
}

// pair inserts two users and the couple they belong to, in Lagos time.
func pair(t *testing.T, db *database.DB) (coupleID, ada, ben uuid.UUID) {
	t.Helper()
	ctx := context.Background()
	exec := func(sql string, args ...any) {
		t.Helper()
		if _, err := db.Q(ctx).Exec(ctx, sql, args...); err != nil {
			t.Fatalf("%s: %v", sql, err)
		}
	}
	now := time.Now().UTC().Truncate(time.Microsecond)
	ada, ben, coupleID = uuid.New(), uuid.New(), uuid.New()
	for id, name := range map[uuid.UUID]string{ada: "Ada Example", ben: "Ben Example"} {
		exec(`INSERT INTO users (id, email, display_name, password_hash, created_at, updated_at)
		      VALUES ($1, $2, $3, 'hash', $4, $4)`, id, "test+"+uuid.NewString()+"@example.com", name, now)
	}
	exec(`INSERT INTO couples (id, name, timezone, created_by, created_at, updated_at)
	      VALUES ($1, 'Ada & Ben', 'Africa/Lagos', $2, $3, $3)`, coupleID, ada, now)
	for _, id := range []uuid.UUID{ada, ben} {
		exec(`INSERT INTO couple_members (id, couple_id, user_id, joined_at) VALUES ($1, $2, $3, $4)`, uuid.New(), coupleID, id, now)
	}
	return coupleID, ada, ben
}

// seeded is a couple's 2026 and the ids a test needs to name.
type seeded struct {
	note, benNote, entry uuid.UUID
}

func seed(t *testing.T, db *database.DB, coupleID, ada, ben uuid.UUID) seeded {
	t.Helper()
	ctx := context.Background()
	exec := func(sql string, args ...any) {
		t.Helper()
		if _, err := db.Q(ctx).Exec(ctx, sql, args...); err != nil {
			t.Fatalf("%s: %v", sql, err)
		}
	}
	at := func(d time.Time) time.Time { return d.Add(10 * time.Hour) }
	answer := func(who uuid.UUID, d time.Time, question, text, verdict string) {
		// A verdict is only ever kept beside the guess it judges.
		var v, guess *string
		if verdict != "" {
			g := "A GUESS at the other's answer"
			v, guess = &verdict, &g
		}
		exec(`INSERT INTO daily_answers (id, couple_id, author_id, asked_on, question, text, guess, verdict, created_at, updated_at)
		      VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $9)`, uuid.New(), coupleID, who, d, question, text, guess, v, at(d))
	}

	// Two questions both answered, one only Ben did, and one from last year.
	answer(ada, on(2026, time.March, 3), "What felt like home this week?", "Cooking with the radio on.", "spot_on")
	answer(ben, on(2026, time.March, 3), "What felt like home this week?", "Your key in the door.", "")
	answer(ada, on(2026, time.October, 9), "What are you looking forward to?", "The trip in December.", "")
	answer(ben, on(2026, time.October, 9), "What are you looking forward to?", "An empty weekend.", "close")
	answer(ben, on(2026, time.November, 2), "What are you afraid to ask for?", "SEALED: only Ben has answered this.", "")
	answer(ada, on(2025, time.June, 1), "Last year's question", "Last year's answer.", "")
	answer(ben, on(2025, time.June, 1), "Last year's question", "Last year's other answer.", "")

	var s seeded
	s.note, s.benNote, s.entry = uuid.New(), uuid.New(), uuid.New()
	exec(`INSERT INTO appreciations (id, couple_id, from_id, date, text, created_at) VALUES ($1, $2, $3, $4, $5, $6)`,
		s.note, coupleID, ada, on(2026, time.April, 12), "Thank you for waiting up for me.", at(on(2026, time.April, 12)))
	exec(`INSERT INTO appreciations (id, couple_id, from_id, date, text, created_at) VALUES ($1, $2, $3, $4, $5, $6)`,
		s.benNote, coupleID, ben, on(2026, time.August, 20), "You carried the whole week and never said so.", at(on(2026, time.August, 20)))
	exec(`INSERT INTO journal_entries (id, couple_id, author_id, date, tag, text, created_at) VALUES ($1, $2, $3, $4, 'Gratitude', $5, $6)`,
		s.entry, coupleID, ben, on(2026, time.April, 13), "A slow morning with nowhere to be.", at(on(2026, time.April, 13)))

	// A prayer week: one point, prayed by both, answered in May.
	weekID, pointID := uuid.New(), uuid.New()
	exec(`INSERT INTO prayer_weeks (id, couple_id, week_start, setter_user_id, status, created_at, updated_at)
	      VALUES ($1, $2, $3, $4, 'published', $5, $5)`, weekID, coupleID, on(2026, time.April, 5), ada, at(on(2026, time.April, 5)))
	exec(`INSERT INTO prayer_points (id, week_id, position, title, answered_at, answered_by, answer_note, created_at, updated_at)
	      VALUES ($1, $2, 0, 'The new job', $3, $4, 'She got it.', $5, $5)`, pointID, weekID, at(on(2026, time.May, 2)), ada, at(on(2026, time.April, 5)))
	for _, who := range []uuid.UUID{ada, ben} {
		exec(`INSERT INTO prayer_completions (point_id, user_id, prayed_on, completed_at) VALUES ($1, $2, $3, $4)`,
			pointID, who, on(2026, time.April, 6), at(on(2026, time.April, 6)))
	}
	exec(`INSERT INTO prayer_requests (id, couple_id, author_id, asked_on, text, prayed_by, prayed_at, created_at, updated_at)
	      VALUES ($1, $2, $3, $4, 'My interview', $5, $6, $6, $6)`, uuid.New(), coupleID, ada, on(2026, time.April, 7), ben, at(on(2026, time.April, 7)))

	// Two memories, one with a photograph; a plan that happened and one ahead.
	exec(`INSERT INTO memories (id, couple_id, title, date, photo_id, created_at, updated_at)
	      VALUES ($1, $2, 'The beach at dusk', $3, 'amorae/test/beach', $4, $4)`, uuid.New(), coupleID, on(2026, time.July, 4), at(on(2026, time.July, 4)))
	exec(`INSERT INTO memories (id, couple_id, title, date, created_at, updated_at)
	      VALUES ($1, $2, 'First day in the flat', $3, $4, $4)`, uuid.New(), coupleID, on(2026, time.January, 9), at(on(2026, time.January, 9)))
	exec(`INSERT INTO events (id, couple_id, title, date, done, created_by, kind, created_at, updated_at)
	      VALUES ($1, $2, 'Dinner out', $3, true, $4, 'together', $5, $5)`, uuid.New(), coupleID, on(2026, time.February, 14), ada, at(on(2026, time.February, 1)))
	exec(`INSERT INTO events (id, couple_id, title, date, done, created_by, kind, created_at, updated_at)
	      VALUES ($1, $2, 'New year walk', $3, false, $4, 'together', $5, $5)`, uuid.New(), coupleID, on(2026, time.December, 31), ada, at(on(2026, time.December, 1)))
	return s
}

func newService(db *database.DB, coupleID uuid.UUID, m yearbook.Model, clock *time.Time) *yearbook.Service {
	return newServiceIf(db, coupleID, m, clock, true)
}

func newServiceIf(db *database.DB, coupleID uuid.UUID, m yearbook.Model, clock *time.Time, agreed bool) *yearbook.Service {
	return yearbook.NewService(yearbook.NewPostgresRepository(db), fixedCouple{coupleID}, album{}, m,
		func(context.Context, uuid.UUID) (bool, error) { return agreed, nil },
		func() time.Time { return *clock }, quiet())
}

func code(err error) string {
	var e *apperr.Error
	if errors.As(err, &e) {
		return e.Code
	}
	return ""
}

func TestService_AYearOpensInItsLastWeek(t *testing.T) {
	db := dbtest.New(t)
	ctx := context.Background()
	coupleID, ada, ben := pair(t, db)
	seed(t, db, coupleID, ada, ben)
	clock := time.Date(2026, time.December, 25, 12, 0, 0, 0, time.UTC)
	svc := newService(db, coupleID, nil, &clock)

	years, err := svc.Years(ctx, ada)
	if err != nil {
		t.Fatal(err)
	}
	if len(years) != 1 || years[0].Year != 2025 || !years[0].Over {
		t.Fatalf("on 25 December the open years are %+v, want only 2025", years)
	}
	if _, err := svc.Get(ctx, ada, 2026); code(err) != "not_available" {
		t.Fatalf("2026 on 25 December: %v, want not_available", err)
	}

	// Lagos is an hour ahead: 23:30 UTC on the 25th is already the 26th there.
	clock = time.Date(2026, time.December, 25, 23, 30, 0, 0, time.UTC)
	years, err = svc.Years(ctx, ben)
	if err != nil {
		t.Fatal(err)
	}
	if len(years) != 2 || years[0].Year != 2026 || years[0].Over {
		t.Fatalf("on 26 December the open years are %+v, want 2026 (not over) then 2025", years)
	}
	if _, err := svc.Get(ctx, ben, 2031); code(err) != "not_available" {
		t.Fatalf("a year with nothing in it: %v, want not_available", err)
	}
}

func TestService_TheYearIsCountedAndOnlyWhatBothCanRead(t *testing.T) {
	db := dbtest.New(t)
	ctx := context.Background()
	coupleID, ada, ben := pair(t, db)
	seed(t, db, coupleID, ada, ben)
	// Another couple's year, which must never be read.
	otherID, cleo, dan := pair(t, db)
	if _, err := db.Q(ctx).Exec(ctx, `INSERT INTO appreciations (id, couple_id, from_id, date, text, created_at)
		VALUES ($1, $2, $3, $4, 'SOMEBODY ELSE', now())`, uuid.New(), otherID, cleo, on(2026, time.April, 12)); err != nil {
		t.Fatal(err)
	}
	_ = dan
	clock := time.Date(2026, time.December, 30, 12, 0, 0, 0, time.UTC)
	svc := newService(db, coupleID, nil, &clock)

	book, err := svc.Get(ctx, ada, 2026)
	if err != nil {
		t.Fatal(err)
	}
	want := yearbook.Counts{Prayed: 2, PrayerWeeks: 1, Answered: 1, Requests: 1, Questions: 2, SpotOn: 1,
		Memories: 2, Plans: 1, Notes: 2, Journal: 1, Days: 10}
	if book.Counts != want {
		t.Errorf("counts = %+v\n  want   %+v", book.Counts, want)
	}
	if book.Over || book.Year != 2026 || book.From != on(2026, time.January, 1) || book.To != on(2026, time.December, 31) {
		t.Errorf("book = %d %s..%s over=%v", book.Year, book.From, book.To, book.Over)
	}
	if book.Busiest == nil || book.Busiest.Month != "2026-04" || book.Busiest.Days != 4 {
		t.Errorf("busiest = %+v, want April with 4 days", book.Busiest)
	}
	if book.First == nil || book.First.Type != "memory" || book.First.Title != "First day in the flat" {
		t.Errorf("first = %+v, want the memory of 9 January", book.First)
	}
	if len(book.Questions) != 2 || len(book.Notes) != 2 || len(book.Journal) != 1 || len(book.Answered) != 1 {
		t.Fatalf("lines: %d questions, %d notes, %d journal, %d answered", len(book.Questions), len(book.Notes), len(book.Journal), len(book.Answered))
	}
	if book.Answered[0].Title != "The new job" || book.Answered[0].Note != "She got it." {
		t.Errorf("answered = %+v", book.Answered[0])
	}
	if len(book.Photos) != 1 || svc.PhotoURL(book.Photos[0]) != "https://photos.example/amorae/test/beach" {
		t.Errorf("photos = %+v", book.Photos)
	}

	var all strings.Builder
	for _, q := range book.Questions {
		all.WriteString(q.Question + q.Answers[0].Text + q.Answers[1].Text)
	}
	for _, n := range book.Notes {
		all.WriteString(n.Text)
	}
	for _, sealed := range []string{"SEALED", "afraid to ask", "SOMEBODY ELSE", "Last year", "A GUESS"} {
		if strings.Contains(all.String(), sealed) {
			t.Errorf("the book shows %q, which is not this couple's to read this year", sealed)
		}
	}

	// It is one book: Ben opens the same one.
	bens, err := svc.Get(ctx, ben, 2026)
	if err != nil {
		t.Fatal(err)
	}
	if bens.Counts != book.Counts || len(bens.Notes) != len(book.Notes) || bens.Notes[0].ID != book.Notes[0].ID {
		t.Errorf("Ben's book differs from Ada's")
	}
}

func TestService_TheModelOnlyChoosesAndIsAskedOnceADay(t *testing.T) {
	db := dbtest.New(t)
	ctx := context.Background()
	coupleID, ada, ben := pair(t, db)
	s := seed(t, db, coupleID, ada, ben)
	clock := time.Date(2026, time.December, 30, 12, 0, 0, 0, time.UTC)
	// It picks one real line, one that does not exist, and tries to write.
	m := &model{reply: `{"questions":["q2","q8"],"notes":["n2"],"journal":["j1"],"notes_text":["You two are wonderful."],"title":"A year of love"}`}
	svc := newService(db, coupleID, m, &clock)

	book, err := svc.Get(ctx, ada, 2026)
	if err != nil {
		t.Fatal(err)
	}
	if len(m.asked) != 1 {
		t.Fatalf("the model was asked %d times, want once", len(m.asked))
	}
	for _, leak := range []string{"Ada", "Ben", "Example", ada.String(), ben.String(), s.note.String(), "SEALED", "A GUESS", "2026", "The new job", "My interview"} {
		if strings.Contains(m.asked[0], leak) {
			t.Errorf("the model was shown %q:\n%s", leak, m.asked[0])
		}
	}
	// Every line shown is one of theirs, word for word.
	theirs := map[string]bool{"Thank you for waiting up for me.": true, "You carried the whole week and never said so.": true}
	for _, n := range book.Notes {
		if !theirs[n.Text] {
			t.Errorf("the book shows a note nobody wrote: %q", n.Text)
		}
	}
	if len(book.Journal) != 1 || book.Journal[0].ID != s.entry {
		t.Errorf("journal = %+v", book.Journal)
	}

	// Ben, the same day: the same book, and nobody is asked again.
	if _, err := svc.Get(ctx, ben, 2026); err != nil {
		t.Fatal(err)
	}
	if len(m.asked) != 1 {
		t.Errorf("the model was asked again on the same day (%d times)", len(m.asked))
	}

	// A line deleted afterwards is gone from the book without anyone choosing again.
	if _, err := db.Q(ctx).Exec(ctx, `DELETE FROM appreciations WHERE id = $1`, s.benNote); err != nil {
		t.Fatal(err)
	}
	book, err = svc.Get(ctx, ada, 2026)
	if err != nil {
		t.Fatal(err)
	}
	if len(book.Notes) != 1 || book.Notes[0].ID != s.note || len(m.asked) != 1 {
		t.Errorf("after deleting a note: notes = %+v, asked %d times", book.Notes, len(m.asked))
	}

	// Once the year is over it is chosen one last time, then kept.
	clock = time.Date(2027, time.January, 3, 12, 0, 0, 0, time.UTC)
	for i := 0; i < 2; i++ {
		if book, err = svc.Get(ctx, ada, 2026); err != nil {
			t.Fatal(err)
		}
	}
	clock = time.Date(2027, time.February, 3, 12, 0, 0, 0, time.UTC)
	if book, err = svc.Get(ctx, ben, 2026); err != nil {
		t.Fatal(err)
	}
	if len(m.asked) != 2 || !book.Over {
		t.Errorf("after the year ended: asked %d times (want 2 in all), over=%v", len(m.asked), book.Over)
	}
}

func TestService_AModelThatFailsStillOpensTheBook(t *testing.T) {
	db := dbtest.New(t)
	ctx := context.Background()
	coupleID, ada, ben := pair(t, db)
	seed(t, db, coupleID, ada, ben)
	clock := time.Date(2026, time.December, 30, 12, 0, 0, 0, time.UTC)
	m := &model{err: errors.New("the model answered 429")}
	svc := newService(db, coupleID, m, &clock)

	book, err := svc.Get(ctx, ada, 2026)
	if err != nil {
		t.Fatal(err)
	}
	if len(book.Questions) != 2 || len(book.Notes) != 2 || len(book.Journal) != 1 {
		t.Errorf("the rules should have chosen: %d questions, %d notes, %d journal", len(book.Questions), len(book.Notes), len(book.Journal))
	}
	// Not asked again that day, however often the book is opened.
	if _, err := svc.Get(ctx, ben, 2026); err != nil {
		t.Fatal(err)
	}
	if len(m.asked) != 1 {
		t.Errorf("a failing model was asked %d times in one day", len(m.asked))
	}
}

func TestService_TheModelWaitsForBothToAgree(t *testing.T) {
	db := dbtest.New(t)
	coupleID, ada, ben := pair(t, db)
	seed(t, db, coupleID, ada, ben)
	clock := time.Date(2026, time.December, 30, 12, 0, 0, 0, time.UTC)
	m := &refusingModel{t: t}
	book, err := newServiceIf(db, coupleID, m, &clock, false).Get(context.Background(), ada, 2026)
	if err != nil || len(book.Notes) == 0 {
		t.Fatalf("the book should open by the rules: %+v, %v", book.Notes, err)
	}
}

type refusingModel struct{ t *testing.T }

func (m *refusingModel) JSON(context.Context, []ai.Message, float64) (string, error) {
	m.t.Error("the model was sent their words without a yes from both")
	return "{}", nil
}
