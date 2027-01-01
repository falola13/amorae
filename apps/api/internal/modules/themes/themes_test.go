package themes_test

import (
	"context"
	"errors"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"

	"github.com/google/uuid"

	"github.com/falola13/amorae/apps/api/internal/modules/themes"
	"github.com/falola13/amorae/apps/api/internal/platform/apperr"
	"github.com/falola13/amorae/apps/api/internal/platform/authctx"
	"github.com/falola13/amorae/apps/api/internal/platform/database"
	"github.com/falola13/amorae/apps/api/internal/platform/database/dbtest"
	"github.com/falola13/amorae/apps/api/internal/platform/httpx"
	"github.com/falola13/amorae/apps/api/internal/platform/metrics"
)

// couples maps each person to their couple.
type couples map[uuid.UUID]uuid.UUID

func (c couples) CoupleFor(_ context.Context, userID uuid.UUID) (uuid.UUID, error) {
	return c[userID], nil
}

func exec(t *testing.T, db *database.DB, sql string, args ...any) {
	t.Helper()
	if _, err := db.Q(context.Background()).Exec(context.Background(), sql, args...); err != nil {
		t.Fatalf("%s: %v", sql, err)
	}
}

func pair(t *testing.T, db *database.DB, timezone string) (coupleID, one, two uuid.UUID) {
	t.Helper()
	now := time.Now().UTC().Truncate(time.Microsecond)
	coupleID, one, two = uuid.New(), uuid.New(), uuid.New()
	for _, id := range []uuid.UUID{one, two} {
		exec(t, db, `INSERT INTO users (id, email, display_name, password_hash, created_at, updated_at)
		      VALUES ($1, $2, 'Example', 'hash', $3, $3)`, id, "test+"+uuid.NewString()+"@example.com", now)
	}
	exec(t, db, `INSERT INTO couples (id, name, timezone, created_by, created_at, updated_at)
	      VALUES ($1, 'Example', $2, $3, $4, $4)`, coupleID, timezone, one, now)
	for _, id := range []uuid.UUID{one, two} {
		exec(t, db, `INSERT INTO couple_members (id, couple_id, user_id, joined_at) VALUES ($1, $2, $3, $4)`,
			uuid.New(), coupleID, id, now)
	}
	return coupleID, one, two
}

func code(err error) string {
	var e *apperr.Error
	if errors.As(err, &e) {
		return e.Code
	}
	return ""
}

func want(t *testing.T, err error, c string) {
	t.Helper()
	if code(err) != c {
		t.Errorf("err = %v, want %s", err, c)
	}
}

// addTheme writes a year of its own, well clear of the real ones.
func addTheme(t *testing.T, db *database.DB, year int) {
	t.Helper()
	exec(t, db, `DELETE FROM themes WHERE year = $1`, year)
	exec(t, db, `INSERT INTO themes (id, year, title, scripture_ref, scripture_version, scripture_text,
		artwork_url, artwork_alt, artwork_width, artwork_height)
		VALUES ($1, $2, 'A later year', 'Psalm 1:3', 'KJV', 'Words', '/themes/x.webp', 'Artwork', 10, 10)`, uuid.New(), year)
	t.Cleanup(func() { exec(t, db, `DELETE FROM themes WHERE year = $1`, year) })
}

func TestService_TheYearDecidesTheTheme(t *testing.T) {
	db := dbtest.New(t)
	ctx := context.Background()
	coupleID, ada, _ := pair(t, db, "Africa/Lagos")
	addTheme(t, db, 2028)
	clock := time.Date(2026, 12, 31, 22, 59, 0, 0, time.UTC)
	svc := themes.NewService(themes.NewPostgresRepository(db), couples{ada: coupleID}, func() time.Time { return clock })

	// 23:59 on New Year's Eve in Lagos: 2027 is written, and not yet theirs.
	if got, err := svc.List(ctx, ada); err != nil || len(got) != 0 {
		t.Fatalf("before the year: %+v, %v", got, err)
	}
	_, err := svc.Get(ctx, ada, 2027)
	want(t, err, "not_found")

	// Their midnight, an hour before UTC's.
	clock = clock.Add(time.Minute)
	got, err := svc.List(ctx, ada)
	if err != nil || len(got) != 1 || got[0].Theme.Title != "Rooted & Fruitful" || !got[0].Active {
		t.Fatalf("on the day: %+v, %v", got, err)
	}
	v, err := svc.Get(ctx, ada, 2027)
	if err != nil {
		t.Fatal(err)
	}
	if v.Theme.ScriptureRef != "Isaiah 37:31" || len(v.Lines) != 10 || v.Lines[0].AuthorID != nil {
		t.Errorf("view = %+v", v)
	}

	// The next year takes its place, and 2027 stays to be read.
	clock = time.Date(2028, 3, 1, 12, 0, 0, 0, time.UTC)
	got, err = svc.List(ctx, ada)
	if err != nil || len(got) != 2 || got[0].Theme.Year != 2028 || !got[0].Active || got[1].Active {
		t.Fatalf("a year on: %+v, %v", got, err)
	}
	if v, err = svc.Get(ctx, ada, 2027); err != nil || v.Active {
		t.Errorf("2027 in 2028: active = %v, %v", v.Active, err)
	}

	// A year nobody has written a theme for shows none as this year's.
	clock = time.Date(2029, 1, 1, 12, 0, 0, 0, time.UTC)
	got, err = svc.List(ctx, ada)
	if err != nil || len(got) != 2 || got[0].Active || got[1].Active {
		t.Errorf("a year without one: %+v, %v", got, err)
	}
}

func TestService_LinesAreSharedAndTheThemesOwnAreNot(t *testing.T) {
	db := dbtest.New(t)
	ctx := context.Background()
	one, ada, ben := pair(t, db, "UTC")
	other, eve, _ := pair(t, db, "UTC")
	now := func() time.Time { return time.Date(2027, 2, 1, 12, 0, 0, 0, time.UTC) }
	svc := themes.NewService(themes.NewPostgresRepository(db), couples{ada: one, ben: one, eve: other}, now)

	_, err := svc.AddLine(ctx, ada, 2027, "wish", "Something")
	want(t, err, "validation_failed")
	_, err = svc.AddLine(ctx, ada, 2027, "prayer", "   ")
	want(t, err, "validation_failed")
	_, err = svc.AddLine(ctx, ada, 2027, "prayer", strings.Repeat("a", 301))
	want(t, err, "validation_failed")
	_, err = svc.AddLine(ctx, ada, 2031, "prayer", "Too far ahead")
	want(t, err, "not_found")

	l, err := svc.AddLine(ctx, ada, 2027, "prayer", "  A home of our own  ")
	if err != nil || l.Text != "A home of our own" {
		t.Fatalf("line = %+v, %v", l, err)
	}
	// Ben may put it right; another couple can neither see it nor touch it.
	if l, err = svc.UpdateLine(ctx, ben, l.ID, "A home of our own, this year"); err != nil || l.Text != "A home of our own, this year" {
		t.Errorf("line = %+v, %v", l, err)
	}
	_, err = svc.UpdateLine(ctx, eve, l.ID, "Mine now")
	want(t, err, "not_found")
	want(t, svc.DeleteLine(ctx, eve, l.ID), "not_found")
	if v, err := svc.Get(ctx, eve, 2027); err != nil || len(v.Lines) != 10 {
		t.Errorf("another couple sees %d lines, %v", len(v.Lines), err)
	}
	v, err := svc.Get(ctx, ben, 2027)
	if err != nil || len(v.Lines) != 11 || v.Lines[10].ID != l.ID {
		t.Fatalf("lines = %+v, %v", v.Lines, err)
	}

	_, err = svc.UpdateLine(ctx, ada, v.Lines[0].ID, "Different words")
	want(t, err, "not_found")
	want(t, svc.DeleteLine(ctx, ada, v.Lines[0].ID), "not_found")

	if err := svc.DeleteLine(ctx, ben, l.ID); err != nil {
		t.Error(err)
	}
	want(t, svc.DeleteLine(ctx, ben, l.ID), "not_found")
}

func TestService_APrivateReflectionStaysPrivate(t *testing.T) {
	db := dbtest.New(t)
	ctx := context.Background()
	one, ada, ben := pair(t, db, "UTC")
	clock := time.Date(2027, 2, 1, 12, 0, 0, 0, time.UTC)
	svc := themes.NewService(themes.NewPostgresRepository(db), couples{ada: one, ben: one}, func() time.Time { return clock })
	entries := func(who uuid.UUID) []themes.Entry {
		t.Helper()
		v, err := svc.Get(ctx, who, 2027)
		if err != nil {
			t.Fatal(err)
		}
		return v.Entries
	}
	latest := func(who uuid.UUID) *themes.Latest {
		t.Helper()
		got, err := svc.List(ctx, who)
		if err != nil {
			t.Fatal(err)
		}
		return got[0].Latest
	}

	e, err := svc.AddEntry(ctx, ada, 2027, themes.NewEntry{Kind: "reflection", Text: "Only for me", Private: true})
	if err != nil {
		t.Fatal(err)
	}
	if got := entries(ada); len(got) != 1 || !got[0].Private || got[0].Date.Format(time.DateOnly) != "2027-02-01" {
		t.Errorf("hers = %+v", got)
	}
	if got := entries(ben); len(got) != 0 {
		t.Errorf("his = %+v", got)
	}
	if l := latest(ben); l != nil {
		t.Errorf("a private one is hinted at: %+v", l)
	}
	// He cannot change it, or learn that it is there.
	_, err = svc.UpdateEntry(ctx, ben, e.ID, "Changed", false)
	want(t, err, "not_found")
	want(t, svc.DeleteEntry(ctx, ben, e.ID), "not_found")

	// Shared, then taken back.
	if _, err = svc.UpdateEntry(ctx, ada, e.ID, "For us both", false); err != nil {
		t.Fatal(err)
	}
	if got := entries(ben); len(got) != 1 || got[0].Text != "For us both" {
		t.Errorf("his = %+v", got)
	}
	if l := latest(ben); l == nil || l.Kind != themes.Reflection {
		t.Errorf("latest = %+v", l)
	}
	if l := latest(ada); l != nil {
		t.Errorf("her own is news to her: %+v", l)
	}
	if _, err = svc.UpdateEntry(ctx, ada, e.ID, "For us both", true); err != nil {
		t.Fatal(err)
	}
	if got := entries(ben); len(got) != 0 {
		t.Errorf("his = %+v", got)
	}
}

func TestService_TheJournal(t *testing.T) {
	db := dbtest.New(t)
	ctx := context.Background()
	one, ada, ben := pair(t, db, "UTC")
	other, eve, _ := pair(t, db, "UTC")
	clock := time.Date(2027, 2, 1, 12, 0, 0, 0, time.UTC)
	svc := themes.NewService(themes.NewPostgresRepository(db), couples{ada: one, ben: one, eve: other}, func() time.Time { return clock })
	add := func(who uuid.UUID, n themes.NewEntry) (themes.Entry, error) { return svc.AddEntry(ctx, who, 2027, n) }

	_, err := add(ada, themes.NewEntry{Kind: "answered", Text: "Kept to myself", Private: true})
	want(t, err, "validation_failed")
	_, err = add(ada, themes.NewEntry{Kind: "story", Text: "Words"})
	want(t, err, "validation_failed")
	_, err = add(ada, themes.NewEntry{Kind: "testimony", Text: " "})
	want(t, err, "validation_failed")
	_, err = add(ada, themes.NewEntry{Kind: "testimony", Text: strings.Repeat("a", 2001)})
	want(t, err, "validation_failed")

	point, err := svc.AddLine(ctx, ada, 2027, "prayer", "A home of our own")
	if err != nil {
		t.Fatal(err)
	}
	declaration, err := svc.AddLine(ctx, ada, 2027, "declaration", "We build together")
	if err != nil {
		t.Fatal(err)
	}
	_, err = add(ada, themes.NewEntry{Kind: "testimony", Text: "Words", LineID: &point.ID})
	want(t, err, "validation_failed")
	_, err = add(ada, themes.NewEntry{Kind: "answered", Text: "Words", LineID: &declaration.ID})
	want(t, err, "not_found")
	_, err = add(eve, themes.NewEntry{Kind: "answered", Text: "Words", LineID: &point.ID})
	want(t, err, "not_found")

	answer, err := add(ben, themes.NewEntry{Kind: "answered", Text: "We got the keys", LineID: &point.ID})
	if err != nil || answer.LineID == nil || *answer.LineID != point.ID {
		t.Fatalf("answer = %+v, %v", answer, err)
	}
	// Shared with her, and still only his to change.
	_, err = svc.UpdateEntry(ctx, ada, answer.ID, "Changed", false)
	want(t, err, "not_found")
	_, err = svc.UpdateEntry(ctx, ben, answer.ID, "We got the keys", true)
	want(t, err, "validation_failed")

	// The prayer point goes; what happened stays.
	if err := svc.DeleteLine(ctx, ada, point.ID); err != nil {
		t.Fatal(err)
	}
	v, err := svc.Get(ctx, ada, 2027)
	if err != nil || len(v.Entries) != 1 || v.Entries[0].LineID != nil || v.Entries[0].Text != "We got the keys" {
		t.Errorf("entries = %+v, %v", v.Entries, err)
	}

	// Still open to write in once the year is over.
	clock = time.Date(2028, 6, 1, 12, 0, 0, 0, time.UTC)
	if _, err := add(ada, themes.NewEntry{Kind: "answered", Text: "It came in its own time"}); err != nil {
		t.Errorf("a late answer: %v", err)
	}
	if err := svc.DeleteEntry(ctx, ben, answer.ID); err != nil {
		t.Error(err)
	}
}

// What goes over the wire, through the real routes: a private reflection is
// not in what the other partner is sent, and a bad address is a plain 404.
func TestHandler(t *testing.T) {
	db := dbtest.New(t)
	coupleID, ada, ben := pair(t, db, "UTC")
	svc := themes.NewService(themes.NewPostgresRepository(db), couples{ada: coupleID, ben: coupleID},
		func() time.Time { return time.Date(2027, 2, 1, 12, 0, 0, 0, time.UTC) })
	mux := http.NewServeMux()
	themes.NewHandler(svc).RegisterRoutes(httpx.NewRouter(mux, func(h http.Handler) http.Handler { return h }, metrics.New()))
	call := func(who uuid.UUID, method, path, body string) (int, string) {
		t.Helper()
		req := httptest.NewRequest(method, path, strings.NewReader(body))
		req.Header.Set("Content-Type", "application/json")
		rec := httptest.NewRecorder()
		mux.ServeHTTP(rec, req.WithContext(authctx.WithUserID(req.Context(), who)))
		return rec.Code, rec.Body.String()
	}

	if status, body := call(ada, "POST", "/themes/2027/entries",
		`{"kind":"reflection","text":"Only for me","private":true}`); status != http.StatusCreated || !strings.Contains(body, `"private":true`) {
		t.Fatalf("%d %s", status, body)
	}
	if status, body := call(ada, "GET", "/themes/2027", ""); status != http.StatusOK ||
		!strings.Contains(body, "Only for me") || !strings.Contains(body, `"ours":false`) || !strings.Contains(body, "/themes/2027.webp") {
		t.Errorf("%d %s", status, body)
	}
	for _, path := range []string{"/themes/2027", "/themes"} {
		if status, body := call(ben, "GET", path, ""); status != http.StatusOK ||
			strings.Contains(body, "Only for me") || strings.Contains(body, "reflection") {
			t.Errorf("%s: %d %s", path, status, body)
		}
	}
	for _, c := range []struct {
		method, path, body string
		status             int
	}{
		{"GET", "/themes/next", "", http.StatusNotFound},
		{"GET", "/themes/2031", "", http.StatusNotFound},
		{"PUT", "/themes/lines/nope", `{"text":"x"}`, http.StatusNotFound},
		{"DELETE", "/themes/entries/nope", "", http.StatusNotFound},
	} {
		if status, body := call(ada, c.method, c.path, c.body); status != c.status {
			t.Errorf("%s %s: %d %s", c.method, c.path, status, body)
		}
	}
}
