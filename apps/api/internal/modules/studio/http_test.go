package studio_test

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"log/slog"
	"net/http"
	"net/http/httptest"
	"os"
	"regexp"
	"strings"
	"sync"
	"testing"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"

	"github.com/falola13/amorae/apps/api/internal/modules/studio"
	"github.com/falola13/amorae/apps/api/internal/platform/apperr"
	"github.com/falola13/amorae/apps/api/internal/platform/authctx"
	"github.com/falola13/amorae/apps/api/internal/platform/database"
	"github.com/falola13/amorae/apps/api/internal/platform/database/dbtest"
	"github.com/falola13/amorae/apps/api/internal/platform/httpx"
	"github.com/falola13/amorae/apps/api/internal/platform/idempotency"
	"github.com/falola13/amorae/apps/api/internal/platform/metrics"
	"github.com/falola13/amorae/apps/api/internal/platform/middleware"
)

// stage is Studio over HTTP on a real database, with a clock that stands
// still until it is moved. Ada makes, Ben receives, Cy is in another couple.
type stage struct {
	t            *testing.T
	db           *database.DB
	srv          http.Handler
	storage      *fakeStorage
	cleanup      *studio.Cleanup
	mu           sync.Mutex
	clock        time.Time
	couple       uuid.UUID
	ada, ben, cy uuid.UUID
	eventsDown   bool
}

func (s *stage) now() time.Time {
	s.mu.Lock()
	defer s.mu.Unlock()
	return s.clock
}

func (s *stage) at(rfc string) {
	s.t.Helper()
	at, err := time.Parse(time.RFC3339Nano, rfc)
	if err != nil {
		s.t.Fatal(err)
	}
	s.mu.Lock()
	s.clock = at
	s.mu.Unlock()
}

func (s *stage) exec(sql string, args ...any) {
	s.t.Helper()
	if _, err := s.db.Q(context.Background()).Exec(context.Background(), sql, args...); err != nil {
		s.t.Fatalf("%s: %v", sql, err)
	}
}

func (s *stage) count(sql string, args ...any) (n int) {
	s.t.Helper()
	if err := s.db.Q(context.Background()).QueryRow(context.Background(), sql, args...).Scan(&n); err != nil {
		s.t.Fatalf("%s: %v", sql, err)
	}
	return n
}

// Space is the live couple, asked of the database every time.
func (s *stage) Space(ctx context.Context, userID uuid.UUID) (studio.Space, error) {
	var sp studio.Space
	var partner *uuid.UUID
	err := s.db.Q(ctx).QueryRow(ctx, `
		SELECT c.id, c.timezone, (SELECT user_id FROM couple_members o WHERE o.couple_id = c.id AND o.user_id <> $1 AND o.ended_at IS NULL)
		FROM couples c JOIN couple_members m ON m.couple_id = c.id
		WHERE m.user_id = $1 AND m.ended_at IS NULL AND c.dissolved_at IS NULL`, userID).Scan(&sp.CoupleID, &sp.Timezone, &partner)
	if errors.Is(err, pgx.ErrNoRows) {
		return sp, apperr.NotFound("no_couple", "You are not in a couple.")
	}
	if partner != nil {
		sp.PartnerID = *partner
	}
	return sp, err
}

func (s *stage) ReadAnchor(ctx context.Context, viewerID, eventID uuid.UUID) (studio.Anchor, error) {
	if s.eventsDown {
		return studio.Anchor{}, errors.New("events are down")
	}
	sp, err := s.Space(ctx, viewerID)
	if err != nil {
		return studio.Anchor{}, err
	}
	a := studio.Anchor{Timezone: sp.Timezone}
	err = s.db.Q(ctx).QueryRow(ctx, `SELECT to_char(date, 'YYYY-MM-DD'), COALESCE(to_char(start_time, 'HH24:MI'), '')
		FROM events WHERE id = $1 AND couple_id = $2`, eventID, sp.CoupleID).Scan(&a.Date, &a.StartTime)
	if errors.Is(err, pgx.ErrNoRows) {
		return a, apperr.NotFound("event_not_found", "That event isn't here.")
	}
	return a, err
}

type fakeStorage struct {
	mu        sync.Mutex
	files     map[string]studio.StoredFile
	destroyed []string
	failing   bool
}

func (f *fakeStorage) Ticket(key string, _ time.Time) (studio.UploadTicket, error) {
	return studio.UploadTicket{UploadURL: "https://upload.invalid", Fields: map[string]string{"public_id": key, "signature": "s3cret-signature"}}, nil
}

func (f *fakeStorage) Lookup(_ context.Context, key string) (studio.StoredFile, error) {
	f.mu.Lock()
	defer f.mu.Unlock()
	if file, ok := f.files[key]; ok {
		return file, nil
	}
	return studio.StoredFile{}, studio.ErrFileMissing
}

func (f *fakeStorage) Open(_ context.Context, key string, _ int64, _ int) (studio.Media, error) {
	if f.failing {
		return studio.Media{}, errors.New("https://provider.invalid/secret-address is down")
	}
	return studio.Media{Body: io.NopCloser(strings.NewReader("picture")), MIME: "image/webp", Bytes: 7}, nil
}

func (f *fakeStorage) Destroy(_ context.Context, key string) error {
	f.mu.Lock()
	defer f.mu.Unlock()
	if f.failing {
		return errors.New("down")
	}
	f.destroyed = append(f.destroyed, key)
	return nil
}

func newStage(t *testing.T) *stage { return newStageWith(t, true) }

func newStageWith(t *testing.T, editing bool) *stage {
	t.Helper()
	s := &stage{t: t, db: dbtest.New(t), storage: &fakeStorage{files: map[string]studio.StoredFile{}}}
	s.at("2027-01-10T09:00:00Z")
	s.couple, s.ada, s.ben = s.pair("Ada", "Ben")
	_, s.cy, _ = s.pair("Cy", "Di")
	s.serve(editing)
	return s
}

func (s *stage) serve(editing bool) {
	reg, err := studio.NewRegistry()
	if err != nil {
		s.t.Fatal(err)
	}
	log := slog.New(slog.NewTextHandler(io.Discard, nil))
	m := metrics.New()
	repo := studio.NewPostgresRepository(s.db, reg)
	svc := studio.NewService(repo, s, s, s.db, reg, s.now, studio.Options{Editing: editing, Storage: s.storage, Metrics: m, Log: log})
	s.cleanup = studio.NewCleanup(repo, s.storage, m)
	h := studio.NewHandler(svc, studio.NewReader(studio.NewPostgresReader(s.db, reg), s, reg, s.now), s.now)

	mux := http.NewServeMux()
	auth := func(next http.Handler) http.Handler {
		return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			if id, err := uuid.Parse(r.Header.Get("X-User")); err == nil {
				r = r.WithContext(authctx.WithUserID(r.Context(), id))
			}
			next.ServeHTTP(w, r)
		})
	}
	router := httpx.NewRouter(mux, auth, m).Version(httpx.V1)
	h.RegisterRoutes(router.WithAuthed(h.Member, middleware.Idempotent(idempotency.NewPostgresStore(s.db), time.Now, log)),
		router.WithAuthed(h.Member))
	s.srv = mux
}

func (s *stage) pair(a, b string) (couple, one, two uuid.UUID) {
	s.t.Helper()
	couple, one, two = uuid.New(), uuid.New(), uuid.New()
	at := s.now()
	for id, name := range map[uuid.UUID]string{one: a, two: b} {
		s.exec(`INSERT INTO users (id, email, display_name, password_hash, created_at, updated_at) VALUES ($1, $2, $3, 'hash', $4, $4)`,
			id, "studio+"+uuid.NewString()+"@example.com", name+" Example", at)
	}
	s.exec(`INSERT INTO couples (id, name, timezone, created_by, created_at, updated_at) VALUES ($1, $2, 'Africa/Lagos', $3, $4, $4)`, couple, a+" & "+b, one, at)
	for _, id := range []uuid.UUID{one, two} {
		s.exec(`INSERT INTO couple_members (id, couple_id, user_id, joined_at) VALUES ($1, $2, $3, $4)`, uuid.New(), couple, id, at)
	}
	return couple, one, two
}

type reply struct {
	t      *testing.T
	status int
	body   string
	header http.Header
}

func (s *stage) call(as uuid.UUID, method, path string, body any, key ...string) reply {
	s.t.Helper()
	var raw []byte
	switch b := body.(type) {
	case nil:
	case string:
		raw = []byte(b)
	default:
		raw, _ = json.Marshal(b)
	}
	req := httptest.NewRequest(method, "/v1/studio"+path, bytes.NewReader(raw))
	req.Header.Set("X-User", as.String())
	if len(key) > 0 {
		req.Header.Set("Idempotency-Key", key[0])
	}
	w := httptest.NewRecorder()
	s.srv.ServeHTTP(w, req)
	return reply{s.t, w.Code, w.Body.String(), w.Header()}
}

func (r reply) want(status int) reply {
	r.t.Helper()
	if r.status != status {
		r.t.Fatalf("status = %d, want %d: %.600s", r.status, status, r.body)
	}
	return r
}

func (r reply) code(status int, code string) {
	r.t.Helper()
	r.want(status)
	if !strings.Contains(r.body, `"`+code+`"`) {
		r.t.Errorf("want %s in %s", code, r.body)
	}
}

func (r reply) into(dst any) {
	r.t.Helper()
	if err := json.Unmarshal([]byte(r.body), &struct {
		Data any `json:"data"`
	}{dst}); err != nil {
		r.t.Fatalf("%v in %.300s", err, r.body)
	}
}

var serverNow = regexp.MustCompile(`"server_now":"[^"]*"`)

func (r reply) lacks(secrets ...string) reply {
	r.t.Helper()
	body := serverNow.ReplaceAllString(r.body, "") // the clock is no secret
	for _, x := range secrets {
		if strings.Contains(body, x) {
			r.t.Errorf("%q leaked in %.800s", x, r.body)
		}
	}
	return r
}

func (r reply) has(wants ...string) reply {
	r.t.Helper()
	for _, x := range wants {
		if !strings.Contains(r.body, x) {
			r.t.Errorf("%q missing from %.800s", x, r.body)
		}
	}
	return r
}

type draft struct {
	ID       uuid.UUID       `json:"id"`
	Revision int64           `json:"revision"`
	State    string          `json:"state"`
	Document json.RawMessage `json:"document"`
	Source   *struct {
		EventID *uuid.UUID `json:"event_id"`
		Status  string     `json:"status"`
	} `json:"source"`
	Opened struct {
		Releases []json.RawMessage `json:"releases"`
	} `json:"opened"`
}

func fixture(t *testing.T, name string) string {
	t.Helper()
	raw, err := os.ReadFile("contract/fixtures/" + name + ".json")
	if err != nil {
		t.Fatal(err)
	}
	return string(raw)
}

// dinner is Ada's saved, unpublished Valentine's experience.
func (s *stage) dinner() draft {
	s.t.Helper()
	return s.saved(fixture(s.t, "valentine"))
}

func (s *stage) saved(doc string) draft {
	s.t.Helper()
	var d draft
	s.call(s.ada, "POST", "/experiences", map[string]any{"occasion": "valentine", "event_date": "2027-02-14", "timezone": "Africa/Lagos",
		"final_local_time": "19:00", "countdown_days": 7, "blank": true}).want(201).into(&d)
	return s.save(d, doc)
}

func (s *stage) save(d draft, doc string) draft {
	s.t.Helper()
	s.call(s.ada, "PUT", path(d, "/draft"), put(d.Revision, doc)).want(200).into(&d)
	return d
}

func put(revision int64, doc string) string {
	return fmt.Sprintf(`{"expected_revision": %d, "document": %s}`, revision, doc)
}

func path(d draft, rest string) string { return "/experiences/" + d.ID.String() + rest }

func (s *stage) publish(d draft) draft {
	s.t.Helper()
	s.call(s.ada, "POST", path(d, "/publish"), map[string]any{"expected_revision": d.Revision, "confirm": true}).want(200)
	s.call(s.ada, "GET", path(d, ""), nil).want(200).into(&d)
	return d
}

const (
	note   = "00000000-0000-4000-8000-0000000000a1"
	finale = "00000000-0000-4000-8000-0000000000a2"
)

// Everything about the dinner that Ben must not meet before its time.
var later = []string{finale, "At dinner", "0000000000b2", "0000000000b3", "0000000000c1", "window seat", "night-gold", "2027-02-14",
	"Dinner, and one thing before it", "valentine"}

// ST-04, ST-05, ST-26.
func TestTheDinnerOpensToTheMillisecond(t *testing.T) {
	s := newStage(t)
	d := s.dinner()
	got := "/received/" + d.ID.String()
	nothing := s.call(s.cy, "GET", "/received/"+uuid.NewString(), nil).want(404).body

	hidden := func(when string) {
		t.Helper()
		if b := s.call(s.ben, "GET", got, nil).want(404).body; b != nothing {
			t.Errorf("%s: the refusal says more than it should: %s", when, b)
		}
		s.call(s.ben, "GET", "/received", nil).want(200).lacks(d.ID.String()).has(`"items":[]`)
	}
	hidden("saved, not published")
	d = s.publish(d)
	hidden("published")
	s.at("2027-02-07T06:59:59.999Z")
	hidden("a millisecond before")
	// Asking for another time changes nothing.
	s.call(s.ben, "GET", got+"?now=2028-01-01T00:00:00Z&at=2028", nil).want(404)

	s.at("2027-02-07T07:00:00Z")
	first := s.call(s.ben, "GET", got, nil).want(200)
	first.has("I booked the table", `"stage":"active"`, `"server_now"`).lacks(later...).lacks("countdown", "source", "revision", "creator")
	s.call(s.ben, "GET", "/received", nil).want(200).has(d.ID.String(), "A note first", `"unopened":1`).lacks(later...)

	s.at("2027-02-14T17:59:59.999Z")
	s.call(s.ben, "GET", got, nil).want(200).lacks(later...)
	s.at("2027-02-14T18:00:00Z")
	s.call(s.ben, "GET", got, nil).want(200).has("window seat", `"stage":"final"`, "0000000000c3", "#14100e")
	s.at("2027-02-20T18:00:00Z")
	s.call(s.ben, "GET", got, nil).want(200).has("I booked the table", "window seat", `"stage":"archived"`)

	// Nobody else, whoever they are and whatever they ask for.
	s.call(s.cy, "GET", got, nil).want(404)
	s.call(s.ada, "GET", got, nil).want(404)
	for _, as := range []uuid.UUID{s.ben, s.cy} {
		for _, p := range []string{"", "/versions", "/assets"} {
			if b := s.call(as, "GET", path(d, p), nil).want(404).body; b != nothing {
				t.Errorf("%s answered %s", p, b)
			}
		}
		s.call(as, "POST", path(d, "/validate"), map[string]any{"expected_revision": d.Revision}).want(404)
		s.call(as, "POST", path(d, "/cancel"), map[string]any{"expected_revision": d.Revision, "confirm": true}).want(404)
		s.call(as, "PUT", path(d, "/draft"), put(d.Revision, fixture(t, "valentine"))).want(404)
	}
}

// ST-03: looking at a draft is only looking.
func TestReviewChangesNothing(t *testing.T) {
	s := newStage(t)
	d := s.dinner()
	before := s.call(s.ada, "GET", path(d, ""), nil).want(200).body
	s.call(s.ada, "POST", path(d, "/validate"), map[string]any{"expected_revision": d.Revision}).want(200).
		has(`"errors":[]`, `"opens_at":"2027-02-07T07:00:00Z"`, `"final_at":"2027-02-14T18:00:00Z"`)
	if after := s.call(s.ada, "GET", path(d, ""), nil).want(200).body; after != before {
		t.Error("validating changed the draft")
	}
	if n := s.count(`SELECT count(*) FROM studio_releases WHERE experience_id = $1`, d.ID); n != 0 {
		t.Errorf("%d chapters exist before publishing", n)
	}
}

// ST-01, ST-24 in part: each sees only their own.
func TestBothMakeSomethingAtOnce(t *testing.T) {
	s := newStage(t)
	body := func(title string) map[string]any {
		return map[string]any{"occasion": "custom", "occasion_label": "A year of faith", "title": title, "event_date": "2027-06-01", "timezone": "Africa/Lagos", "countdown_days": 0}
	}
	var wg sync.WaitGroup
	for as, title := range map[uuid.UUID]string{s.ada: "From Ada", s.ben: "From Ben"} {
		wg.Add(1)
		go func() {
			defer wg.Done()
			if r := s.call(as, "POST", "/experiences", body(title)); r.status != 201 {
				t.Errorf("%s: %d %s", title, r.status, r.body)
			}
		}()
	}
	wg.Wait()
	s.call(s.ada, "GET", "/experiences", nil).want(200).has("From Ada").lacks("From Ben")
	s.call(s.ben, "GET", "/experiences", nil).want(200).has("From Ben").lacks("From Ada")
}

// ST-06: what opened stays as it opened, down to its colours.
func TestAnOpenedChapterNeverChanges(t *testing.T) {
	s := newStage(t)
	d := s.publish(s.dinner())
	got := "/received/" + d.ID.String()
	s.at("2027-02-07T07:00:00Z")
	chapter := func() string {
		var r struct {
			Chapters []json.RawMessage `json:"chapters"`
		}
		s.call(s.ben, "GET", got, nil).want(200).into(&r)
		return string(r.Chapters[0])
	}
	opened := chapter()

	// A draft save alone is invisible.
	restyled := strings.Replace(fixture(t, "valentine"), `"palette_id": "cream-ink"`, `"palette_id": "sea-mist"`, 1)
	restyled = strings.Replace(restyled, "window seat", "last slice", 1)
	d = s.save(d, restyled)
	if chapter() != opened {
		t.Fatal("saving a draft changed what Ben reads")
	}
	d = s.publish(d)
	if chapter() != opened {
		t.Error("publishing new colours repainted an opened chapter")
	}
	s.at("2027-02-14T18:00:00Z")
	s.call(s.ben, "GET", got, nil).want(200).has("last slice", "#e9f0f1").lacks("window seat")
	s.at("2027-02-07T08:00:00Z")

	// Its words, its place and its existence are all fixed.
	for name, change := range map[string][2]string{
		"reworded": {"Wear the blue one.", "Wear the red one."},
		"relabel":  {"A note first", "Another name"},
		"retimed":  {`"local_date": "2027-02-07", "local_time": "08:00"`, `"local_date": "2027-02-08", "local_time": "08:00"`},
	} {
		edited := s.save(d, strings.Replace(restyled, change[0], change[1], 1))
		s.call(s.ada, "POST", path(d, "/validate"), map[string]any{"expected_revision": edited.Revision}).want(200).has("studio_release_opened")
		s.call(s.ada, "POST", path(d, "/publish"), map[string]any{"expected_revision": edited.Revision, "confirm": true}).code(409, "studio_release_opened")
		if chapter() != opened {
			t.Errorf("%s: the chapter changed", name)
		}
		d = edited
	}
	// The promised finale is fixed too.
	d = s.save(d, strings.NewReplacer(`"event_date": "2027-02-14"`, `"event_date": "2027-02-15"`).Replace(restyled))
	s.call(s.ada, "POST", path(d, "/publish"), map[string]any{"expected_revision": d.Revision, "confirm": true}).code(409, "studio_schedule_frozen")
	if len(d.Opened.Releases) != 1 {
		t.Errorf("the editor was told of %d opened chapters, want 1", len(d.Opened.Releases))
	}
}

// ST-07.
func TestCompetingWritesHaveOneWinner(t *testing.T) {
	s := newStage(t)
	d := s.dinner()
	statuses := make([]int, 6)
	var wg sync.WaitGroup
	for i := range statuses {
		wg.Add(1)
		go func() {
			defer wg.Done()
			if i%2 == 0 {
				statuses[i] = s.call(s.ada, "PUT", path(d, "/draft"), put(d.Revision, fixture(t, "valentine"))).status
			} else {
				statuses[i] = s.call(s.ada, "POST", path(d, "/publish"), map[string]any{"expected_revision": d.Revision, "confirm": true}).status
			}
		}()
	}
	wg.Wait()
	won := 0
	for _, st := range statuses {
		switch st {
		case 200:
			won++
		case 409:
		default:
			t.Errorf("status %d", st)
		}
	}
	if won != 1 {
		t.Errorf("%d writes won from one revision: %v", won, statuses)
	}
	s.call(s.ada, "PUT", path(d, "/draft"), put(d.Revision, fixture(t, "valentine"))).code(409, "studio_revision_conflict")
}

// A publish waiting its turn while a chapter opens goes by the time it got it.
func TestPublishReadsTheClockAfterTheLock(t *testing.T) {
	s := newStage(t)
	d := s.publish(s.dinner())
	d = s.save(d, strings.Replace(fixture(t, "valentine"), "Wear the blue one.", "Changed my mind.", 1))
	s.at("2027-02-07T06:59:59Z")

	ctx := context.Background()
	locked, release, done := make(chan struct{}), make(chan struct{}), make(chan reply, 1)
	go func() {
		_ = s.db.InTx(ctx, func(ctx context.Context) error {
			_, err := s.db.Q(ctx).Exec(ctx, `SELECT 1 FROM studio_experiences WHERE id = $1 FOR UPDATE`, d.ID)
			close(locked)
			<-release
			return err
		})
	}()
	<-locked
	go func() {
		done <- s.call(s.ada, "POST", path(d, "/publish"), map[string]any{"expected_revision": d.Revision, "confirm": true})
	}()
	time.Sleep(150 * time.Millisecond)
	s.at("2027-02-07T07:00:00Z")
	close(release)
	(<-done).code(409, "studio_release_opened")
	s.call(s.ben, "GET", "/received/"+d.ID.String(), nil).want(200).has("Wear the blue one.").lacks("Changed my mind")
}

// ST-08.
func TestARepeatedRequestHappensOnceAndIsReauthorised(t *testing.T) {
	s := newStage(t)
	body := map[string]any{"occasion": "appreciation", "title": "Only mine", "event_date": "2027-02-01", "timezone": "Africa/Lagos", "countdown_days": 0}
	key := uuid.NewString()
	first := s.call(s.ada, "POST", "/experiences", body, key).want(201)
	again := s.call(s.ada, "POST", "/experiences", body, key).want(201)
	if again.body != first.body || again.header.Get("Idempotent-Replay") != "true" {
		t.Error("the second send was not a replay of the first")
	}
	if n := s.count(`SELECT count(*) FROM studio_experiences WHERE creator_id = $1`, s.ada); n != 1 {
		t.Errorf("%d were made", n)
	}
	s.call(s.ben, "POST", "/experiences", body, key).want(201).lacks(first.body[20:60])

	s.exec(`UPDATE couple_members SET ended_at = $2 WHERE couple_id = $1`, s.couple, s.now())
	s.exec(`UPDATE couples SET dissolved_at = $2 WHERE id = $1`, s.couple, s.now())
	s.call(s.ada, "POST", "/experiences", body, key).want(404).lacks("Only mine")
}

// ST-14: leaving ends it at once.
func TestEndingTheCoupleClosesEverything(t *testing.T) {
	s := newStage(t)
	d := s.publish(s.dinner())
	s.at("2027-02-14T18:00:00Z")
	s.call(s.ben, "GET", "/received/"+d.ID.String(), nil).want(200)
	s.exec(`UPDATE couple_members SET ended_at = $2 WHERE couple_id = $1 AND user_id = $3`, s.couple, s.now(), s.ben)
	for _, c := range []struct {
		as uuid.UUID
		p  string
	}{{s.ben, "/received/" + d.ID.String()}, {s.ben, "/received"}, {s.ada, "/experiences"}, {s.ada, path(d, "")}} {
		if r := s.call(c.as, "GET", c.p, nil); r.status < 400 || strings.Contains(r.body, "window seat") {
			t.Errorf("%s still answers %d", c.p, r.status)
		}
	}
	s.call(s.ada, "POST", path(d, "/cancel"), map[string]any{"expected_revision": d.Revision, "confirm": true}).want(409)
}

// ST-18.
func TestCancelling(t *testing.T) {
	s := newStage(t)
	got := func(d draft) string { return "/received/" + d.ID.String() }
	cancel := func(d draft) reply {
		return s.call(s.ada, "POST", path(d, "/cancel"), map[string]any{"expected_revision": d.Revision, "confirm": true})
	}
	early, midway := s.publish(s.dinner()), s.publish(s.dinner())
	s.call(s.ada, "POST", path(early, "/cancel"), map[string]any{"expected_revision": early.Revision}).want(400)
	cancel(early).want(200)
	s.at("2027-02-07T07:00:00Z")
	s.call(s.ben, "GET", got(early), nil).want(404)
	cancel(midway).want(200).has(`"state":"cancelled"`)
	s.at("2027-02-14T18:00:00Z")
	s.call(s.ben, "GET", got(midway), nil).want(200).has("I booked the table", `"stage":"archived"`).lacks(later...)
	cancel(midway).code(409, "studio_nothing_to_cancel")
	s.call(s.ada, "POST", path(midway, "/publish"), map[string]any{"expected_revision": midway.Revision, "confirm": true}).code(409, "studio_cancelled")
	// Nobody saw the first, so it can be deleted; somebody saw the second.
	s.call(s.ada, "DELETE", path(midway, ""), nil).code(409, "studio_already_seen")
	s.call(s.ada, "DELETE", path(early, ""), nil).want(204)
}

func TestSomethingCancelledUnseenCanBeScheduledAgain(t *testing.T) {
	s := newStage(t)
	d := s.publish(s.dinner())
	s.call(s.ada, "POST", path(d, "/cancel"), map[string]any{"expected_revision": d.Revision, "confirm": true}).want(200)
	d = s.publish(d)
	s.at("2027-02-07T07:00:00Z")
	s.call(s.ben, "GET", "/received/"+d.ID.String(), nil).want(200).has("I booked the table")
}

// A change after publishing isn't what the recipient gets until it is published
// too, and the creator is told so. A revision that changed nothing isn't one.
func TestUnpublishedChanges(t *testing.T) {
	s := newStage(t)
	d := s.dinner()
	said := func(want bool) {
		t.Helper()
		flag := fmt.Sprintf(`"unpublished_changes":%v`, want)
		s.call(s.ada, "GET", path(d, ""), nil).want(200).has(flag)
		s.call(s.ada, "GET", "/experiences", nil).want(200).has(flag)
	}
	said(false)
	d = s.publish(d)
	said(false)
	same := string(d.Document)
	d = s.save(d, strings.Replace(same, "window seat", "corner table", 1))
	said(true)
	d = s.save(d, same)
	said(false)
	d = s.save(d, strings.Replace(same, "window seat", "corner table", 1))
	d = s.publish(d)
	said(false)
}

// ST-02, and a countdown that says only what it was allowed to.
func TestACountdownShowsItsTitleAndNothingElse(t *testing.T) {
	s := newStage(t)
	d := s.publish(s.saved(fixture(t, "birthday")))
	got := "/received/" + d.ID.String()
	s.at("2027-05-15T22:59:59.999Z")
	s.call(s.ben, "GET", got, nil).want(404)
	s.at("2027-05-15T23:00:00Z")
	s.call(s.ben, "GET", got, nil).want(200).
		has(`"stage":"countdown"`, "Something is coming", `"ends_at":"2027-06-14T23:00:00Z"`, `"chapters":[]`).
		lacks("Thirty days", "Day 1", "aa0000000001", "birthday")
	s.call(s.ben, "GET", "/received", nil).want(200).has("Something is coming").lacks("Thirty days", "Day 1")
	// Taken back before anything opened, it has gone.
	s.call(s.ada, "POST", path(d, "/cancel"), map[string]any{"expected_revision": d.Revision, "confirm": true}).want(200)
	s.call(s.ben, "GET", got, nil).want(404)
}

// A single letter tonight: no date to plan, no notice.
func TestOpeningNow(t *testing.T) {
	s := newStage(t)
	var d draft
	s.call(s.ada, "POST", "/experiences", map[string]any{"occasion": "just-because", "event_date": "2027-01-10", "timezone": "Africa/Lagos",
		"countdown_days": 0, "final_local_time": "21:00", "template_id": "minimalist", "template_version": 1}).want(201).into(&d)
	var doc struct {
		Releases []struct{ ID string } `json:"releases"`
	}
	_ = json.Unmarshal(d.Document, &doc)
	if len(doc.Releases) != 1 {
		t.Fatalf("%d chapters to start with", len(doc.Releases))
	}
	send := map[string]any{"expected_revision": d.Revision, "confirm": true, "release_now_ids": []string{doc.Releases[0].ID}}
	s.call(s.ada, "POST", path(d, "/publish"), send).code(400, "studio_not_ready") // nothing written yet
	d = s.save(d, strings.Replace(string(d.Document), `"paragraphs":[""]`, `"paragraphs":["I just wanted to say it."]`, 1))
	send["expected_revision"] = d.Revision
	s.call(s.ada, "POST", path(d, "/publish"), send).want(200).has(`"final_at":"2027-01-10T09:00:00Z"`)
	s.call(s.ben, "GET", "/received/"+d.ID.String(), nil).want(200).has("I just wanted to say it.", `"stage":"final"`)
}

// ST-22.
func TestClosingStudioLeavesTheReaderOpen(t *testing.T) {
	s := newStage(t)
	d := s.publish(s.dinner())
	s.serve(false)
	s.at("2027-02-07T07:00:00Z")
	s.call(s.ben, "GET", "/received/"+d.ID.String(), nil).want(200).has("I booked the table")
	s.call(s.ada, "PUT", path(d, "/draft"), put(d.Revision, fixture(t, "valentine"))).code(403, "studio_disabled")
	s.call(s.ada, "GET", "/occasions", nil).want(200).has(`"editing":false`)
	s.call(s.ada, "POST", path(d, "/cancel"), map[string]any{"expected_revision": d.Revision, "confirm": true}).want(200)
}

func TestTheLimitsAndShapesOfRequests(t *testing.T) {
	s := newStage(t)
	d := s.dinner()
	s.call(s.ada, "PUT", path(d, "/draft"), put(d.Revision, strings.Replace(fixture(t, "valentine"), "Tonight", strings.Repeat("x", 140000), 1))).
		code(413, "studio_document_too_large")
	s.call(s.ada, "PUT", path(d, "/draft"), `{"expected_revision": 1, "document": {}, "couple_id": "x"}`).want(400)
	s.call(s.ada, "GET", "/experiences/not-an-id", nil).want(404)
	s.call(s.ada, "GET", "/experiences?cursor=nonsense", nil).want(400)
	for range 9 {
		s.dinner()
	}
	s.call(s.ada, "POST", "/experiences", map[string]any{"occasion": "birthday", "event_date": "2027-02-14", "timezone": "Africa/Lagos"}).
		code(409, "studio_too_many_drafts")

	seen := map[uuid.UUID]bool{}
	next := ""
	for range 5 {
		var p struct {
			Items []struct{ ID uuid.UUID } `json:"items"`
			Next  string                   `json:"next_cursor"`
		}
		s.call(s.ada, "GET", "/experiences?limit=3&cursor="+next, nil).want(200).into(&p)
		for _, i := range p.Items {
			if seen[i.ID] {
				t.Error("the same one on two pages")
			}
			seen[i.ID] = true
		}
		if next = p.Next; next == "" {
			break
		}
	}
	if len(seen) != 10 {
		t.Errorf("paged through %d of 10", len(seen))
	}
}

// Reactions: theirs to leave, on what has opened, and shown to the creator.
func TestReactions(t *testing.T) {
	s := newStage(t)
	d := s.publish(s.dinner())
	s.at("2027-02-07T07:00:00Z")
	on := func(release string) string { return "/received/" + d.ID.String() + "/releases/" + release }
	s.call(s.ben, "POST", on(note)+"/open", nil).want(204)
	s.call(s.ben, "POST", on(note)+"/open", nil).want(204)
	s.call(s.ben, "PUT", on(note)+"/reaction", `{"reaction": "love"}`).want(204)
	s.call(s.ben, "PUT", on(finale)+"/reaction", `{"reaction": "love"}`).want(404)
	s.call(s.ben, "POST", on(finale)+"/open", nil).want(404)
	s.call(s.ada, "PUT", on(note)+"/reaction", `{"reaction": "love"}`).want(404)
	s.call(s.ben, "PUT", on(note)+"/reaction", `{"reaction": "<b>"}`).want(400)
	s.call(s.ben, "GET", "/received/"+d.ID.String(), nil).want(200).has(`"opened":true`, `"reaction":"love"`)
	s.call(s.ada, "GET", path(d, ""), nil).want(200).has(`"` + note + `":"love"`)
	s.call(s.ben, "PUT", on(note)+"/reaction", `{"reaction": null}`).want(204)
	s.call(s.ada, "GET", path(d, ""), nil).want(200).has(`"reactions":{}`)
}
