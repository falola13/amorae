package studio_test

import (
	"context"
	"encoding/json"
	"fmt"
	"strings"
	"testing"

	"github.com/google/uuid"

	"github.com/falola13/amorae/apps/api/internal/modules/studio"
	"github.com/falola13/amorae/apps/api/internal/modules/user"
)

// --- photographs ---

func (s *stage) upload(d draft) (id uuid.UUID, key string) {
	s.t.Helper()
	var got struct {
		ID     uuid.UUID `json:"id"`
		Ticket struct {
			Fields map[string]string `json:"fields"`
		} `json:"ticket"`
	}
	s.call(s.ada, "POST", path(d, "/assets"), map[string]any{"kind": "image", "mime_type": "image/jpeg", "byte_count": 1000}).want(201).into(&got)
	return got.ID, got.Ticket.Fields["public_id"]
}

func (s *stage) photo(d draft) (id uuid.UUID, key string) {
	s.t.Helper()
	id, key = s.upload(d)
	s.storage.files[key] = studio.StoredFile{Version: 7, Format: "jpg", Bytes: 900, Width: 800, Height: 600}
	s.call(s.ada, "PUT", path(d, "/assets/"+id.String()+"/confirm"), nil).want(200).has(`"state":"ready"`)
	return id, key
}

// withPhoto is the dinner with a picture in its second chapter.
func withPhoto(t *testing.T, id uuid.UUID) string {
	t.Helper()
	var doc map[string]any
	if err := json.Unmarshal([]byte(fixture(t, "valentine")), &doc); err != nil {
		t.Fatal(err)
	}
	block := "00000000-0000-4000-8000-0000000000bf"
	doc["blocks"] = append(doc["blocks"].([]any), map[string]any{"id": block, "kind": "gallery", "version": 1, "variant": "grid",
		"props": map[string]any{"photos": []any{map[string]any{"asset_id": id, "alt": "Us"}}}})
	last := doc["releases"].([]any)[1].(map[string]any)
	last["block_ids"] = append(last["block_ids"].([]any), block)
	if scenes, ok := last["scenes"].([]any); ok && len(scenes) > 0 {
		scene := scenes[len(scenes)-1].(map[string]any)
		scene["block_ids"] = append(scene["block_ids"].([]any), block)
	}
	raw, _ := json.Marshal(doc)
	return string(raw)
}

// ST-12, ST-36's half about photographs.
func TestPhotographsArePrivateUntilTheirChapterOpens(t *testing.T) {
	s := newStage(t)
	d := s.dinner()
	id, key := s.photo(d)
	media := "/media/" + d.ID.String() + "/" + id.String()

	s.call(s.ada, "GET", media, nil).want(200).has("picture")
	d = s.publish(s.save(d, withPhoto(t, id)))
	s.at("2027-02-14T17:59:59.999Z")
	s.call(s.ben, "GET", media, nil).want(404)
	s.call(s.ben, "GET", "/received/"+d.ID.String(), nil).want(200).lacks(id.String(), key)
	s.at("2027-02-14T18:00:00Z")
	seen := s.call(s.ben, "GET", media+"?w=480", nil).want(200)
	if seen.header.Get("Cache-Control") != "private, no-store" || seen.header.Get("X-Content-Type-Options") != "nosniff" {
		t.Errorf("headers %v", seen.header)
	}
	s.call(s.ben, "GET", media+"?w=481", nil).want(404)
	s.call(s.ben, "GET", "/received/"+d.ID.String(), nil).want(200).has("/api/v1/studio"+media).lacks(key, "upload.invalid", "signature")
	s.call(s.cy, "GET", media, nil).want(404)

	// The provider being down says nothing about the provider.
	s.storage.failing = true
	s.call(s.ben, "GET", media, nil).lacks("provider.invalid", "secret-address").code(503, "studio_media_unavailable")
	s.storage.failing = false

	// Not while anything shows it.
	s.call(s.ada, "DELETE", path(d, "/assets/"+id.String()), nil).code(409, "studio_asset_in_use")
}

func TestUploadsAreCheckedWithTheProvider(t *testing.T) {
	s := newStage(t)
	d := s.dinner()
	ask := func(mime string, bytes int) reply {
		return s.call(s.ada, "POST", path(d, "/assets"), map[string]any{"kind": "image", "mime_type": mime, "byte_count": bytes})
	}
	ask("image/svg+xml", 100).want(400)
	ask("text/html", 100).want(400)
	ask("image/png", 100<<20).want(413)
	s.call(s.ben, "POST", path(d, "/assets"), map[string]any{"kind": "image", "mime_type": "image/png", "byte_count": 10}).want(404)

	confirm := func(id uuid.UUID) reply {
		return s.call(s.ada, "PUT", path(d, "/assets/"+id.String()+"/confirm"), nil)
	}
	id, key := s.upload(d)
	confirm(id).want(409) // said, never done
	s.storage.files[key] = studio.StoredFile{Version: 1, Format: "jpg", Bytes: 5000, Width: 10, Height: 10}
	confirm(id).want(400) // bigger than was asked for
	confirm(id).want(404)
	id, key = s.upload(d)
	s.storage.files[key] = studio.StoredFile{Version: 1, Format: "gif", Bytes: 10, Width: 10, Height: 10}
	confirm(id).want(400)

	// An unconfirmed photo can't be used, nor one from somewhere else, and
	// five may wait at once.
	id, _ = s.upload(d)
	s.call(s.ada, "PUT", path(d, "/draft"), put(d.Revision, withPhoto(t, id))).code(409, "studio_asset_not_ready")
	other, _ := s.photo(s.dinner())
	s.call(s.ada, "PUT", path(d, "/draft"), put(d.Revision, withPhoto(t, other))).code(409, "studio_asset_not_ready")
	for range 4 {
		s.upload(d)
	}
	ask("image/png", 100).want(409)
}

// A signature must not sit in the idempotency ledger, whatever header came.
func TestUploadSignaturesAreNotStored(t *testing.T) {
	s := newStage(t)
	d := s.dinner()
	s.call(s.ada, "POST", path(d, "/assets"), map[string]any{"kind": "image", "mime_type": "image/png", "byte_count": 10}, uuid.NewString()).want(201)
	if n := s.count(`SELECT count(*) FROM idempotency_keys WHERE position('s3cret-signature'::bytea IN body) > 0`); n != 0 {
		t.Error("a signature was stored")
	}
}

// queued is how many files wait to be deleted, of these keys.
func (s *stage) queued(keys ...string) int {
	s.t.Helper()
	return s.count(`SELECT count(*) FROM studio_asset_deletions WHERE provider_key = ANY($1)`, keys)
}

// ST-15, and the deferred keys between chapters and photographs.
func TestEveryDeletionQueuesItsFiles(t *testing.T) {
	for name, remove := range map[string]func(s *stage, d draft){
		"the account": func(s *stage, _ draft) {
			if err := user.NewPostgresRepository(s.db).DeleteMe(context.Background(), s.ada); err != nil {
				s.t.Fatal(err)
			}
		},
		"the couple":     func(s *stage, _ draft) { s.exec(`DELETE FROM couples WHERE id = $1`, s.couple) },
		"the experience": func(s *stage, d draft) { s.exec(`DELETE FROM studio_experiences WHERE id = $1`, d.ID) },
		"cancel then bin it": func(s *stage, d draft) {
			s.call(s.ada, "POST", path(d, "/cancel"), map[string]any{"expected_revision": d.Revision, "confirm": true}).want(200)
			s.call(s.ada, "DELETE", path(d, ""), nil).want(204)
		},
	} {
		t.Run(name, func(t *testing.T) {
			s := newStage(t)
			d := s.dinner()
			id, key := s.photo(d)
			d = s.publish(s.save(d, withPhoto(t, id)))
			remove(s, d)
			if n := s.count(`SELECT count(*) FROM studio_experiences WHERE id = $1`, d.ID); n != 0 {
				t.Fatal("still there")
			}
			if s.queued(key) != 1 {
				t.Error("its file was forgotten")
			}
		})
	}
}

func TestCleanupRetriesAndKeepsWhatIsStillShown(t *testing.T) {
	s := newStage(t)
	d := s.dinner()
	id, key := s.photo(d)
	d = s.save(d, withPhoto(t, id))
	var copied draft
	s.call(s.ada, "POST", path(d, "/duplicate"), map[string]any{"event_date": "2028-02-14", "timezone": "Africa/Lagos", "copy_media": true}).want(201).into(&copied)

	run := func(at string) {
		t.Helper()
		s.at(at)
		// Other tests share the ledger, so it is run until this one's turn has passed.
		for range 50 {
			if _, err := s.cleanup.Run(context.Background(), s.now()); err != nil {
				t.Fatal(err)
			}
			if s.count(`SELECT count(*) FROM studio_asset_deletions WHERE next_attempt_at <= $1`, s.now()) == 0 {
				return
			}
		}
		t.Fatal("the ledger never emptied")
	}
	gone := func() (n int) {
		for _, k := range s.storage.destroyed {
			if k == key {
				n++
			}
		}
		return n
	}
	// The row's time is the database's clock, which is today.
	s.call(s.ada, "DELETE", path(d, ""), nil).want(204)
	run("2030-01-01T00:00:00Z")
	if gone() != 0 || s.queued(key) != 0 {
		t.Fatal("a file the copy still shows was deleted, or left queued")
	}
	s.at("2027-01-10T10:00:00Z")
	s.call(s.ada, "DELETE", path(copied, ""), nil).want(204)
	s.storage.failing = true
	run("2030-01-02T00:00:00Z")
	if s.queued(key) != 1 {
		t.Fatal("a failed deletion was given up")
	}
	s.storage.failing = false
	run("2030-01-05T00:00:00Z")
	if gone() != 1 || s.queued(key) != 0 {
		t.Errorf("deleted %d times, %d queued", gone(), s.queued(key))
	}
}

// --- events ---

func (s *stage) event(couple, by uuid.UUID, date, at string) uuid.UUID {
	s.t.Helper()
	id := uuid.New()
	s.exec(`INSERT INTO events (id, couple_id, created_by, title, date, start_time, created_at, updated_at)
		VALUES ($1, $2, $3, 'Dinner', $4::text::date, NULLIF($5::text, '')::time, $6, $6)`, id, couple, by, date, at, s.now())
	return id
}

func (s *stage) eventRow(id uuid.UUID) (row string) {
	s.t.Helper()
	if err := s.db.Q(context.Background()).QueryRow(context.Background(), `SELECT to_jsonb(e)::text FROM events e WHERE id = $1`, id).Scan(&row); err != nil {
		s.t.Fatal(err)
	}
	return row
}

func anchor(event uuid.UUID, date, at, mode string) map[string]any {
	return map[string]any{"event_id": event, "mode": mode, "reviewed_anchor": map[string]any{"date": date, "start_time": at, "timezone": "Africa/Lagos"}}
}

func fromEvent(event uuid.UUID, date string) map[string]any {
	return map[string]any{"occasion": "valentine", "event_date": date, "timezone": "Africa/Lagos", "final_local_time": "19:00",
		"countdown_days": 7, "source": anchor(event, date, "19:00", "use_event_time")}
}

// ST-23, ST-24, ST-25, ST-28.
func TestALinkedExperienceIsNobodyElsesBusiness(t *testing.T) {
	s := newStage(t)
	dinner := s.event(s.couple, s.ada, "2027-02-14", "19:00")
	before := s.eventRow(dinner)
	entries := "/events/" + dinner.String() + "/entries"
	empty := s.call(s.ben, "GET", entries, nil).want(200).body

	var d, his draft
	s.call(s.ada, "POST", "/experiences", fromEvent(dinner, "2027-02-14")).want(201).into(&d)
	if s.call(s.ben, "GET", entries, nil).want(200).body != empty {
		t.Error("Ben can tell something was made")
	}
	s.call(s.ben, "POST", "/experiences", fromEvent(dinner, "2027-02-14")).want(201).into(&his)
	s.call(s.ada, "GET", entries, nil).want(200).has(d.ID.String()).lacks(his.ID.String())
	s.call(s.ben, "GET", entries, nil).want(200).has(his.ID.String()).lacks(d.ID.String())
	s.call(s.cy, "GET", entries, nil).want(404)
	s.call(s.cy, "POST", "/experiences", fromEvent(dinner, "2027-02-14")).want(404)
	if s.eventRow(dinner) != before {
		t.Error("the event changed")
	}

	d = s.publish(s.save(d, fixture(t, "valentine")))
	// Deleting the dinner moves nothing, and cancelling still works.
	s.exec(`DELETE FROM events WHERE id = $1`, dinner)
	s.call(s.ada, "GET", path(d, ""), nil).want(200).has(`"status":"removed"`)
	s.at("2027-02-07T07:00:00Z")
	s.call(s.ben, "GET", "/received/"+d.ID.String(), nil).want(200).has("I booked the table")
	s.call(s.ada, "POST", path(d, "/cancel"), map[string]any{"expected_revision": d.Revision, "confirm": true}).want(200)
	s.at("2027-02-14T18:00:00Z")
	s.call(s.ben, "GET", "/received/"+d.ID.String(), nil).want(200).lacks("window seat")
}

// ST-27, ST-36.
func TestTheDinnerMoves(t *testing.T) {
	s := newStage(t)
	dinner := s.event(s.couple, s.ben, "2027-02-14", "19:00")
	var d draft
	s.call(s.ada, "POST", "/experiences", fromEvent(dinner, "2027-02-14")).want(201).into(&d)
	d = s.publish(s.save(d, fixture(t, "valentine")))
	scheduled := func() int {
		return s.count(`SELECT count(*) FROM studio_releases WHERE experience_id = $1 AND opens_at IN ('2027-02-07T07:00:00Z', '2027-02-14T18:00:00Z')`, d.ID)
	}
	s.exec(`UPDATE events SET date = '2027-02-15' WHERE id = $1`, dinner)
	s.call(s.ada, "GET", path(d, ""), nil).want(200).has(`"status":"changed"`, `"date":"2027-02-15"`)
	if scheduled() != 2 {
		t.Fatal("moving the dinner moved a delivery")
	}

	moved := strings.NewReplacer("2027-02-14", "2027-02-15", "2027-02-07", "2027-02-08").Replace(fixture(t, "valentine"))
	link := func(date, mode, doc string) reply {
		body := anchor(dinner, date, "19:00", mode)
		body["expected_revision"], body["document"] = d.Revision, json.RawMessage(doc)
		return s.call(s.ada, "PUT", path(d, "/event-link"), body)
	}
	link("2027-02-14", "use_event_time", moved).code(409, "studio_source_changed") // reviewed the old date
	link("2027-02-15", "use_event_time", strings.Replace(moved, "blue one", "red one", 1)).want(400)
	link("2027-02-15", "use_event_time", moved).want(200).has(`"status":"current"`).into(&d)
	if scheduled() != 2 {
		t.Fatal("agreeing to a date published it")
	}
	d = s.publish(d)
	if n := s.count(`SELECT count(*) FROM studio_releases WHERE experience_id = $1 AND opens_at = '2027-02-15T18:00:00Z'`, d.ID); n != 1 {
		t.Error("publishing didn't move the finale")
	}

	// Once the first has opened nothing moves, though the link may be kept.
	s.at("2027-02-08T07:00:00Z")
	s.exec(`UPDATE events SET date = '2027-02-16' WHERE id = $1`, dinner)
	again := strings.NewReplacer("2027-02-15", "2027-02-16", "2027-02-08", "2027-02-09").Replace(moved)
	link("2027-02-16", "use_event_time", again).code(409, "studio_schedule_frozen")
	link("2027-02-16", "keep_schedule", again).want(200).into(&d)

	// The events service failing is a status, never a lost draft.
	s.eventsDown = true
	s.call(s.ada, "GET", path(d, ""), nil).want(200).has(`"status":"unavailable"`)
	s.eventsDown = false
	s.call(s.ada, "DELETE", fmt.Sprintf("%s?expected_revision=%d", path(d, "/event-link"), d.Revision), nil).want(200).lacks(`"source"`)
}

// --- designs and copies ---

// ST-30.
func TestASavedDesignCarriesNothingPrivate(t *testing.T) {
	s := newStage(t)
	d := s.dinner()
	var doc struct{ Theme json.RawMessage }
	_ = json.Unmarshal(d.Document, &doc)
	design := func(extra string) string {
		return fmt.Sprintf(`{"name": "Quiet evening", "design": {"kind": "scene", "theme": %s, "patterns": [
			{"layout": "stack", "advance": "manual", "slots": [{"kind": "letter", "version": 1, "variant": "paper"%s}]}]}}`, doc.Theme, extra)
	}
	s.call(s.ada, "POST", "/designs", design(`, "props": {"paragraphs": ["private"]}`)).want(400)
	s.call(s.ada, "POST", "/designs", design(`, "asset_id": "x"`)).want(400)
	var saved struct {
		ID       uuid.UUID `json:"id"`
		Revision int64     `json:"revision"`
	}
	r := s.call(s.ada, "POST", "/designs", design(""))
	if r.status != 201 {
		t.Fatalf("%d %s", r.status, r.body)
	}
	r.into(&saved)
	one := "/designs/" + saved.ID.String()
	s.call(s.ben, "GET", one, nil).want(404)
	s.call(s.ben, "GET", "/designs", nil).want(200).lacks("Quiet evening")
	s.call(s.ada, "GET", "/designs", nil).want(200).has("Quiet evening")

	edit := strings.Replace(design(""), `{"name"`, `{"expected_revision": 1, "name"`, 1)
	s.call(s.ada, "PUT", one, edit).want(200).has(`"revision":2`)
	s.call(s.ada, "PUT", one, edit).want(409)
	s.call(s.ada, "DELETE", one+"?expected_revision=1", nil).want(409)
	before := s.call(s.ada, "GET", path(d, ""), nil).want(200).body
	s.call(s.ada, "DELETE", one+"?expected_revision=2", nil).want(204)
	if s.call(s.ada, "GET", path(d, ""), nil).want(200).body != before {
		t.Error("deleting a design changed a draft")
	}
}

// ST-33.
func TestRepeatNextYear(t *testing.T) {
	s := newStage(t)
	dinner := s.event(s.couple, s.ada, "2027-02-14", "19:00")
	var d, next draft
	s.call(s.ada, "POST", "/experiences", fromEvent(dinner, "2027-02-14")).want(201).into(&d)
	id, _ := s.photo(d)
	d = s.publish(s.save(d, withPhoto(t, id)))
	s.at("2027-02-14T18:00:00Z")
	s.call(s.ben, "PUT", "/received/"+d.ID.String()+"/releases/"+note+"/reaction", `{"reaction": "joy"}`).want(204)

	again := func(copyMedia bool) {
		s.call(s.ada, "POST", path(d, "/duplicate"), map[string]any{"event_date": "2028-02-29", "timezone": "Africa/Lagos", "copy_media": copyMedia}).
			want(201).lacks(id.String(), note, finale, `"source"`, "joy").
			has(`"state":"draft"`, `"event_date":"2028-02-29"`, `"local_date":"2028-02-22"`, `"published_schedule":[]`).into(&next)
	}
	again(false)
	again(true)
	s.call(s.ada, "GET", path(next, "/assets"), nil).want(200).has(`"state":"ready"`).lacks(id.String())
	s.at("2028-03-01T00:00:00Z")
	s.call(s.ben, "GET", "/received/"+next.ID.String(), nil).want(404)
	s.call(s.ben, "GET", "/received/"+d.ID.String(), nil).want(200).has("window seat", "joy")
}

func TestVersionsGoBack(t *testing.T) {
	s := newStage(t)
	d := s.dinner()
	var v struct {
		ID uuid.UUID `json:"version_id"`
	}
	s.call(s.ada, "POST", path(d, "/checkpoints"), map[string]any{"expected_revision": d.Revision}).want(201).into(&v)
	d = s.save(d, strings.Replace(fixture(t, "valentine"), "blue one", "red one", 1))
	s.call(s.ada, "GET", path(d, "/versions"), nil).want(200).has(v.ID.String(), `"manual"`)
	s.call(s.ada, "POST", path(d, "/restore"), map[string]any{"expected_revision": d.Revision - 1, "version_id": v.ID}).want(409)
	s.call(s.ada, "POST", path(d, "/restore"), map[string]any{"expected_revision": d.Revision, "version_id": v.ID}).want(200).has("blue one").lacks("red one")
	s.call(s.ada, "POST", path(d, "/restore"), map[string]any{"expected_revision": d.Revision + 1, "version_id": uuid.New()}).want(404)
}

// ST-15: the download holds what somebody made and what had reached them.
func TestTheExportStopsWhereTheyDid(t *testing.T) {
	s := newStage(t)
	d := s.publish(s.dinner())
	s.dinner() // never published
	export := func(as uuid.UUID) string {
		t.Helper()
		got, err := studio.NewExporter(s.db).Export(context.Background(), as, s.now(), s.now().AddDate(0, 0, -30))
		if err != nil {
			t.Fatal(err)
		}
		raw, _ := json.Marshal(got)
		return string(raw)
	}
	if b := export(s.ben); b != `{"made":[],"received":[],"designs":[]}` {
		t.Errorf("before anything opened Ben's file says %s", b)
	}
	if a := export(s.ada); strings.Count(a, `"draft":`) != 2 || !strings.Contains(a, `"opens_at":"2027-02-14T18:00:00Z"`) {
		t.Errorf("Ada's file = %.400s", a)
	}
	// They part after the first chapter. The second never reached Ben.
	s.exec(`UPDATE couple_members SET ended_at = '2027-02-10T00:00:00Z' WHERE couple_id = $1`, s.couple)
	s.exec(`UPDATE couples SET dissolved_at = '2027-02-10T00:00:00Z' WHERE id = $1`, s.couple)
	s.at("2027-02-20T00:00:00Z")
	if b := export(s.ben); !strings.Contains(b, "I booked the table") || strings.Contains(b, "window seat") || !strings.Contains(b, d.ID.String()) {
		t.Errorf("after parting Ben's file says %.600s", b)
	}
	if c := export(s.cy); strings.Contains(c, d.ID.String()) {
		t.Error("somebody else's file holds it")
	}
	s.at("2027-03-20T00:00:00Z")
	if b := export(s.ben); strings.Contains(b, "I booked the table") {
		t.Error("still exported after the month is up")
	}
}

func TestAtelierPagesStartPrivateAndPinTheirStyle(t *testing.T) {
	s := newStage(t)
	create := func(occasion, mode string) draft {
		var result draft
		s.call(s.ada, "POST", "/experiences", map[string]any{
			"occasion": occasion, "event_date": "2027-02-14", "final_local_time": "19:00",
			"timezone": "Africa/Lagos", "template_id": "atelier-print", "atelier_pages": mode,
		}).want(201).into(&result)
		return result
	}
	letter := create("valentine", "sample")
	empty := create("anniversary", "blank")
	received := "/received/" + letter.ID.String()
	s.call(s.ben, "GET", received, nil).want(404)
	s.call(s.ada, "GET", path(empty, ""), nil).want(200).
		has("atelier-print", `"scenes":`).lacks("Yours, always")
	s.call(s.ada, "GET", path(letter, ""), nil).want(200).has("Yours, always")

	var doc studio.Document
	if err := json.Unmarshal(letter.Document, &doc); err != nil {
		t.Fatal(err)
	}
	if len(doc.Blocks) != 3 || len(doc.Releases) != 1 || len(doc.Releases[0].Scenes) != 3 {
		t.Fatalf("expected three pages in one draft chapter, got %d blocks and %d chapters", len(doc.Blocks), len(doc.Releases))
	}
	doc.Theme.Quiet = true
	raw, err := json.Marshal(doc)
	if err != nil {
		t.Fatal(err)
	}
	letter = s.save(letter, string(raw))
	s.call(s.ada, "POST", "/designs", map[string]any{
		"name":   "Quiet postcard",
		"design": map[string]any{"kind": "style", "theme": doc.Theme, "patterns": []any{}},
	}).want(201).has("atelier-print", `"quiet":true`).lacks("Yours, always")
	s.call(s.ben, "GET", "/designs", nil).want(200).lacks("Quiet postcard")
	s.call(s.ben, "GET", received, nil).want(404)

	letter = s.publish(letter)
	s.at("2027-02-14T17:59:59.999Z")
	s.call(s.ben, "GET", received, nil).want(404)
	s.at("2027-02-14T18:00:00Z")
	s.call(s.ben, "GET", received, nil).want(200).
		has("Yours, always", `"template_id":"atelier-print"`, `"heading_font":"caveat"`, `"quiet":true`)
}
