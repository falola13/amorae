package birthday_test

import (
	"context"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"

	"github.com/google/uuid"

	"github.com/falola13/amorae/apps/api/internal/modules/anniversary"
	"github.com/falola13/amorae/apps/api/internal/modules/birthday"
	"github.com/falola13/amorae/apps/api/internal/platform/authctx"
	"github.com/falola13/amorae/apps/api/internal/platform/database/dbtest"
	"github.com/falola13/amorae/apps/api/internal/platform/httpx"
	"github.com/falola13/amorae/apps/api/internal/platform/metrics"
)

func str(s string) *string { return &s }

func note(on, text string) birthday.Draft {
	return birthday.Draft{Kind: birthday.KindNote, On: &on, Text: text}
}

func moment(at, text string) birthday.Draft {
	return birthday.Draft{Kind: birthday.KindMoment, At: &at, Text: text}
}

func reason(text string) birthday.Draft {
	return birthday.Draft{Kind: birthday.KindReason, Text: text}
}

// Ben's birthday is 10 March; Ada writes. Lagos is UTC+1.
func TestService_Surprises(t *testing.T) {
	db := dbtest.New(t)
	ctx := context.Background()
	coupleID, ada, ben := pair(t, db)

	clock := time.Date(2027, 2, 20, 12, 0, 0, 0, time.UTC)
	svc := birthday.NewService(birthday.NewPostgresRepository(db), anniversary.NewPostgresRepository(db),
		fixedCouple{coupleID}, nil, func() time.Time { return clock })

	want := func(err error, c string) {
		t.Helper()
		if code(err) != c {
			t.Errorf("err = %v, want %s", err, c)
		}
	}
	add := func(d birthday.Draft) birthday.Surprise {
		t.Helper()
		s, err := svc.AddSurprise(ctx, ada, d)
		if err != nil {
			t.Fatalf("adding %+v: %v", d, err)
		}
		return s
	}
	view := func(id uuid.UUID) birthday.Surprises {
		t.Helper()
		v, err := svc.Surprises(ctx, id)
		if err != nil {
			t.Fatal(err)
		}
		return v
	}

	_, err := svc.AddSurprise(ctx, ada, reason("Too soon"))
	want(err, "too_early")
	_, err = svc.AddSurprise(ctx, ben, reason("Hello"))
	want(err, "no_birthday")
	if v := view(ada); v.ForPartner != nil {
		t.Errorf("a plan 18 days out: %+v", v.ForPartner)
	}

	// 06:30 in Lagos on 5 March: that morning's note can still be written.
	clock = time.Date(2027, 3, 5, 5, 30, 0, 0, time.UTC)
	if p := view(ada).ForPartner; p == nil || !p.Writable || len(p.NoteDates) != 5 || p.NoteDates[0] != "2027-03-05" {
		t.Fatalf("plan = %+v", p)
	}
	for _, on := range []string{"2027-03-02", "2027-03-04", "2027-03-10", "soon"} {
		_, err = svc.AddSurprise(ctx, ada, note(on, "Hello"))
		want(err, "bad_date")
	}
	first := add(note("2027-03-05", "  First note  "))
	second := add(note("2027-03-07", "Second note"))
	third := add(note("2027-03-08", "Third note"))
	if first.Text != "First note" || first.OpensAt.UTC().Format(time.RFC3339) != "2027-03-05T06:00:00Z" {
		t.Errorf("first = %+v", first)
	}
	_, err = svc.AddSurprise(ctx, ada, note("2027-03-07", "Again"))
	want(err, "date_taken")
	_, err = svc.ChangeSurprise(ctx, ada, third.ID, note("2027-03-07", "Third note"))
	want(err, "date_taken")

	for _, at := range []string{"7:00", "24:00", "19:60", "", "06:59", "23:00"} {
		_, err = svc.AddSurprise(ctx, ada, moment(at, "Hello"))
		want(err, "bad_time")
	}
	dinner := add(moment("19:00", "Dinner moment"))
	if dinner.OpensAt.UTC().Format(time.RFC3339) != "2027-03-10T18:00:00Z" {
		t.Errorf("moment opens %v", dinner.OpensAt)
	}
	why := add(reason("You are kind"))
	if why.OpensAt.UTC().Format(time.RFC3339) != "2027-03-09T23:00:00Z" {
		t.Errorf("reason opens %v", why.OpensAt)
	}

	_, err = svc.AddSurprise(ctx, ada, reason(strings.Repeat("é", 281)))
	want(err, "validation_failed")
	_, err = svc.AddSurprise(ctx, ada, moment("10:00", strings.Repeat("é", 601)))
	want(err, "validation_failed")
	_, err = svc.AddSurprise(ctx, ada, reason("   "))
	want(err, "validation_failed")
	_, err = svc.AddSurprise(ctx, ada, birthday.Draft{Kind: "other", Text: "x"})
	want(err, "validation_failed")
	for range 7 {
		add(moment("20:00", "More"))
	}
	_, err = svc.AddSurprise(ctx, ada, moment("21:00", "Ninth"))
	want(err, "limit_reached")
	for range 59 {
		add(reason("Another"))
	}
	_, err = svc.AddSurprise(ctx, ada, reason("Sixty first"))
	want(err, "limit_reached")

	// Before anything opens the recipient learns nothing, and can touch nothing.
	if me := view(ben).ForMe; me == nil || len(me.Opened) != 0 || len(me.Upcoming) != 0 {
		t.Fatalf("Ben before anything opens: %+v", me)
	}
	_, err = svc.OpenSurprise(ctx, ben, first.ID)
	want(err, "not_found")
	_, err = svc.ChangeSurprise(ctx, ben, first.ID, note("2027-03-05", "Mine now"))
	want(err, "not_found")
	want(svc.RemoveSurprise(ctx, ben, first.ID), "not_found")
	want(svc.RemoveSurprise(ctx, ada, uuid.New()), "not_found")

	// The first note has opened: it, and the time of the next note only.
	clock = time.Date(2027, 3, 5, 9, 0, 0, 0, time.UTC)
	me := view(ben).ForMe
	if len(me.Opened) != 1 || me.Opened[0].Text != "First note" ||
		len(me.Upcoming) != 1 || me.Upcoming[0].ID != second.ID || me.Upcoming[0].Kind != "note" {
		t.Fatalf("Ben after one note: %+v", me)
	}
	opened, err := svc.OpenSurprise(ctx, ben, first.ID)
	if err != nil || opened.OpenedAt == nil {
		t.Fatalf("opening: %+v %v", opened, err)
	}
	clock = clock.Add(time.Hour)
	again, err := svc.OpenSurprise(ctx, ben, first.ID)
	if err != nil || !again.OpenedAt.Equal(*opened.OpenedAt) {
		t.Errorf("opening twice moved it: %+v %v", again, err)
	}
	_, err = svc.OpenSurprise(ctx, ada, first.ID)
	want(err, "not_found")
	_, err = svc.ChangeSurprise(ctx, ada, first.ID, note("2027-03-09", "Edited"))
	want(err, "already_open")
	want(svc.RemoveSurprise(ctx, ada, first.ID), "already_open")
	if p := view(ada).ForPartner; len(p.Notes) != 3 || p.Notes[0].OpenedAt == nil ||
		len(p.Moments) != 8 || len(p.Reasons) != 60 {
		t.Errorf("Ada's plan = %+v", p)
	}

	// The author can still change and remove what is sealed.
	moved, err := svc.ChangeSurprise(ctx, ada, third.ID, note("2027-03-09", "Third, moved"))
	if err != nil || moved.OpensAt.UTC().Format(time.RFC3339) != "2027-03-09T06:00:00Z" {
		t.Fatalf("moving: %+v %v", moved, err)
	}
	if err := svc.RemoveSurprise(ctx, ada, second.ID); err != nil {
		t.Fatal(err)
	}

	// The day, 09:00 in Lagos: reasons are open, moments are named but sealed.
	clock = time.Date(2027, 3, 10, 8, 0, 0, 0, time.UTC)
	me = view(ben).ForMe
	if len(me.Opened) != 62 || me.Opened[0].Kind != "note" || me.Opened[2].Kind != "reason" ||
		len(me.Upcoming) != 8 || me.Upcoming[0].ID != dinner.ID {
		t.Fatalf("Ben on the day: opened %d upcoming %+v", len(me.Opened), me.Upcoming)
	}

	// Over the wire, no sealed text reaches him.
	rec := httptest.NewRecorder()
	body := wire(t, svc, ben, rec)
	if rec.Code != http.StatusOK || strings.Contains(body, "Dinner moment") || strings.Contains(body, "More") {
		t.Errorf("sealed text was sent (%d): %s", rec.Code, body)
	}

	_, err = svc.AddSurprise(ctx, ada, moment("08:00", "Too late"))
	want(err, "bad_time")
	_, err = svc.AddSurprise(ctx, ada, reason("Too late"))
	want(err, "already_open")
}

func authAs(userID uuid.UUID) func(http.Handler) http.Handler {
	return func(next http.Handler) http.Handler {
		return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			next.ServeHTTP(w, r.WithContext(authctx.WithUserID(r.Context(), userID)))
		})
	}
}

// wire is what GET /birthday/surprises would send that person.
func wire(t *testing.T, svc *birthday.Service, userID uuid.UUID, rec *httptest.ResponseRecorder) string {
	t.Helper()
	mux := http.NewServeMux()
	router := httpx.NewRouter(mux, authAs(userID), metrics.New())
	birthday.NewHandler(svc).RegisterRoutes(router)
	mux.ServeHTTP(rec, httptest.NewRequest(http.MethodGet, "/birthday/surprises", nil))
	return rec.Body.String()
}
