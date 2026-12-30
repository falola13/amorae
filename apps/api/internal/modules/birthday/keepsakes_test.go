package birthday_test

import (
	"context"
	"errors"
	"fmt"
	"net/http/httptest"
	"strings"
	"testing"
	"time"

	"github.com/google/uuid"

	"github.com/falola13/amorae/apps/api/internal/modules/anniversary"
	"github.com/falola13/amorae/apps/api/internal/modules/birthday"
	"github.com/falola13/amorae/apps/api/internal/platform/database/dbtest"
	"github.com/falola13/amorae/apps/api/internal/platform/photos"
)

// album stands in for Cloudinary.
type album struct {
	destroyed []string
	refuse    bool
}

func (a *album) Ticket(publicID string, _ time.Time) (photos.Ticket, error) {
	return photos.Ticket{UploadURL: "https://upload.example", Fields: map[string]string{"public_id": publicID}}, nil
}

func (a *album) Sized(publicID string, version int64, width int) (string, error) {
	return fmt.Sprintf("https://pictures.example/w%d/v%d/%s", width, version, publicID), nil
}

func (a *album) Destroy(_ context.Context, publicID string) error {
	if a.refuse {
		return errors.New("refused")
	}
	a.destroyed = append(a.destroyed, publicID)
	return nil
}

// Ben's birthday is 10 March; Ada chooses the photos. Lagos is UTC+1.
func TestService_PhotosAreSealedUntilTheDay(t *testing.T) {
	db := dbtest.New(t)
	ctx := context.Background()
	coupleID, ada, ben := pair(t, db)
	clock := time.Date(2027, 2, 1, 12, 0, 0, 0, time.UTC)
	now := func() time.Time { return clock }
	pics := &album{}
	repo, years := birthday.NewPostgresRepository(db), anniversary.NewPostgresRepository(db)
	svc := birthday.NewService(repo, years, fixedCouple{coupleID}, pics, now)

	want := func(err error, c string) {
		t.Helper()
		if code(err) != c {
			t.Errorf("err = %v, want %s", err, c)
		}
	}
	add := func() birthday.Photo {
		t.Helper()
		clock = clock.Add(time.Second)
		p, ticket, err := svc.AddPhoto(ctx, ada)
		if err != nil {
			t.Fatal(err)
		}
		if ticket.Fields["public_id"] != photos.BirthdayPublicID(coupleID, p.ID) {
			t.Errorf("ticket = %+v", ticket)
		}
		return p
	}
	attach := func(p birthday.Photo) {
		t.Helper()
		if _, err := svc.AttachPhoto(ctx, ada, p.ID); err != nil {
			t.Fatal(err)
		}
	}
	plan := func() []birthday.Photo {
		t.Helper()
		v, err := svc.Surprises(ctx, ada)
		if err != nil {
			t.Fatal(err)
		}
		return v.ForPartner.Photos
	}

	_, _, err := svc.AddPhoto(ctx, ada)
	want(err, "too_early")
	_, _, err = svc.AddPhoto(ctx, ben)
	want(err, "no_birthday")

	clock = time.Date(2027, 3, 5, 12, 0, 0, 0, time.UTC)
	_, _, err = birthday.NewService(repo, years, fixedCouple{coupleID}, nil, now).AddPhoto(ctx, ada)
	want(err, "photos_unavailable")

	first, second := add(), add()
	if n := len(plan()); n != 0 {
		t.Errorf("%d photos before any upload finished", n)
	}
	// Uploaded out of order, they keep the order they were chosen in.
	attach(second)
	attach(first)
	if got := plan(); len(got) != 2 || got[0].ID != first.ID || got[1].ID != second.ID {
		t.Fatalf("plan = %+v", got)
	}

	// The recipient can't touch them, or learn that they are there.
	_, err = svc.AttachPhoto(ctx, ben, first.ID)
	want(err, "not_found")
	want(svc.RemovePhoto(ctx, ben, first.ID), "not_found")
	want(svc.RemovePhoto(ctx, ada, uuid.New()), "not_found")
	clock = time.Date(2027, 3, 9, 22, 59, 0, 0, time.UTC)
	if body := wire(t, svc, ben, httptest.NewRecorder()); strings.Contains(body, "pictures.example") {
		t.Errorf("a sealed photo was sent: %s", body)
	}

	// A file that won't delete stays on the page, rather than falsely gone.
	pics.refuse = true
	if err := svc.RemovePhoto(ctx, ada, second.ID); err == nil || len(plan()) != 2 {
		t.Errorf("a refused removal: err %v, %d left", err, len(plan()))
	}
	pics.refuse = false
	if err := svc.RemovePhoto(ctx, ada, second.ID); err != nil {
		t.Fatal(err)
	}
	if len(pics.destroyed) != 1 || pics.destroyed[0] != photos.BirthdayPublicID(coupleID, second.ID) {
		t.Errorf("destroyed %v", pics.destroyed)
	}

	for range birthday.MaxPhotos - 1 {
		attach(add())
	}
	_, _, err = svc.AddPhoto(ctx, ada)
	want(err, "limit_reached")

	// Midnight in Lagos.
	clock = time.Date(2027, 3, 9, 23, 0, 30, 0, time.UTC)
	v, err := svc.Surprises(ctx, ben)
	if err != nil {
		t.Fatal(err)
	}
	if got := v.ForMe.Photos; len(got) != birthday.MaxPhotos || got[0].ID != first.ID {
		t.Errorf("on the day: %+v", got)
	}
	if body := wire(t, svc, ben, httptest.NewRecorder()); strings.Count(body, "pictures.example") != birthday.MaxPhotos {
		t.Errorf("on the day: %s", body)
	}
}

func TestService_AWishIsMadeOnceAndReadNextYear(t *testing.T) {
	db := dbtest.New(t)
	ctx := context.Background()
	coupleID, ada, ben := pair(t, db)
	clock := time.Date(2027, 3, 9, 12, 0, 0, 0, time.UTC)
	svc := birthday.NewService(birthday.NewPostgresRepository(db), anniversary.NewPostgresRepository(db),
		fixedCouple{coupleID}, nil, func() time.Time { return clock })
	want := func(err error, c string) {
		t.Helper()
		if code(err) != c {
			t.Errorf("err = %v, want %s", err, c)
		}
	}
	mine := func() *birthday.Received {
		t.Helper()
		v, err := svc.Surprises(ctx, ben)
		if err != nil {
			t.Fatal(err)
		}
		return v.ForMe
	}

	_, err := svc.MakeWish(ctx, ben, "Too soon")
	want(err, "not_today")

	clock = time.Date(2027, 3, 10, 20, 0, 0, 0, time.UTC)
	_, err = svc.MakeWish(ctx, ada, "Not my birthday")
	want(err, "not_today")
	_, err = svc.MakeWish(ctx, ben, strings.Repeat("é", 601))
	want(err, "validation_failed")
	if mine().Wish != nil {
		t.Error("a wish before one was made")
	}
	if w, err := svc.MakeWish(ctx, ben, "  A house by the sea  "); err != nil || w.Text != "A house by the sea" {
		t.Fatalf("wish = %+v %v", w, err)
	}
	if w, err := svc.MakeWish(ctx, ben, "Something else"); err != nil || w.Text != "A house by the sea" {
		t.Errorf("a second wish = %+v %v", w, err)
	}
	if me := mine(); me.Wish == nil || me.LastWish != nil {
		t.Errorf("tonight = %+v", me)
	}
	// The partner is never told what it was.
	if body := wire(t, svc, ada, httptest.NewRecorder()); strings.Contains(body, "house") {
		t.Errorf("Ada was sent the wish: %s", body)
	}

	// The day after, it is put away.
	clock = time.Date(2027, 3, 11, 9, 0, 0, 0, time.UTC)
	if me := mine(); me.Wish != nil || me.LastWish != nil {
		t.Errorf("the next morning = %+v", me)
	}

	clock = time.Date(2028, 3, 10, 9, 0, 0, 0, time.UTC)
	if me := mine(); me.Wish != nil || me.LastWish == nil || me.LastWish.Text != "A house by the sea" {
		t.Errorf("next year = %+v", me)
	}
	// One left unsaid is still made, and isn't read back as an empty page.
	if w, err := svc.MakeWish(ctx, ben, ""); err != nil || w.Text != "" {
		t.Errorf("an untold wish = %+v %v", w, err)
	}
	clock = time.Date(2029, 3, 10, 9, 0, 0, 0, time.UTC)
	if me := mine(); me.LastWish == nil || me.LastWish.Text != "A house by the sea" {
		t.Errorf("after an untold wish = %+v", me.LastWish)
	}

	// The candle goes out first. The words can come after, even past midnight
	// in Lagos, and then they stand.
	clock = time.Date(2029, 3, 10, 22, 58, 0, 0, time.UTC)
	if w, err := svc.MakeWish(ctx, ben, ""); err != nil || w.Text != "" {
		t.Fatalf("blowing it out = %+v %v", w, err)
	}
	clock = time.Date(2029, 3, 10, 23, 5, 0, 0, time.UTC)
	if w, err := svc.MakeWish(ctx, ben, "A garden"); err != nil || w.Text != "A garden" {
		t.Errorf("written after the candle = %+v %v", w, err)
	}
	if w, err := svc.MakeWish(ctx, ben, ""); err != nil || w.Text != "A garden" {
		t.Errorf("a blank one after it = %+v %v", w, err)
	}
	clock = time.Date(2029, 3, 11, 2, 1, 0, 0, time.UTC)
	_, err = svc.MakeWish(ctx, ben, "Too late")
	want(err, "not_today")
}

// Ada writes under one photo and keeps another for last. Ben's birthday is 10 March.
func TestService_PhotoCaptionsAndTheClosingOne(t *testing.T) {
	db := dbtest.New(t)
	ctx := context.Background()
	coupleID, ada, ben := pair(t, db)
	clock := time.Date(2027, 3, 5, 12, 0, 0, 0, time.UTC)
	now := func() time.Time { return clock }
	repo, years := birthday.NewPostgresRepository(db), anniversary.NewPostgresRepository(db)
	svc := birthday.NewService(repo, years, fixedCouple{coupleID}, &album{}, now)

	add := func() birthday.Photo {
		t.Helper()
		clock = clock.Add(time.Second)
		p, _, err := svc.AddPhoto(ctx, ada)
		if err != nil {
			t.Fatal(err)
		}
		if p, err = svc.AttachPhoto(ctx, ada, p.ID); err != nil {
			t.Fatal(err)
		}
		return p
	}
	plan := func() []birthday.Photo {
		t.Helper()
		v, err := svc.Surprises(ctx, ada)
		if err != nil {
			t.Fatal(err)
		}
		return v.ForPartner.Photos
	}
	first, second, third := add(), add(), add()

	// One line, however it was typed, and the photo's address is unchanged.
	got, err := svc.CaptionPhoto(ctx, ada, first.ID, "  The day\nwe met ")
	if err != nil || got.Caption != "The day we met" {
		t.Fatalf("caption = %q, err %v", got.Caption, err)
	}
	if svc.PhotoURL(got) != svc.PhotoURL(first) {
		t.Errorf("a caption moved the photo: %s, was %s", svc.PhotoURL(got), svc.PhotoURL(first))
	}
	if _, err := svc.CaptionPhoto(ctx, ada, first.ID, strings.Repeat("é", 61)); code(err) != "validation_failed" {
		t.Errorf("a long caption: err = %v", err)
	}
	if _, err := svc.CaptionPhoto(ctx, ada, first.ID, strings.Repeat("é", 60)); err != nil {
		t.Errorf("sixty characters: %v", err)
	}
	if got, err := svc.CaptionPhoto(ctx, ada, first.ID, ""); err != nil || got.Caption != "" {
		t.Errorf("wiping it: %q, err %v", got.Caption, err)
	}
	if _, err := svc.CaptionPhoto(ctx, ben, first.ID, "Mine"); code(err) != "not_found" {
		t.Errorf("the recipient captioned one: err = %v", err)
	}
	if _, err := svc.ClosePhoto(ctx, ben, first.ID, true); code(err) != "not_found" {
		t.Errorf("the recipient chose the last: err = %v", err)
	}

	order := func(want ...birthday.Photo) {
		t.Helper()
		got := plan()
		if len(got) != len(want) {
			t.Fatalf("%d photos, want %d", len(got), len(want))
		}
		for i := range want {
			if got[i].ID != want[i].ID || got[i].Closing != (i == len(want)-1 && want[i].Closing) {
				t.Errorf("photo %d = %s (closing %v)", i, got[i].ID, got[i].Closing)
			}
		}
	}
	// The closing one goes to the end; choosing another puts the first back in its place.
	if _, err := svc.ClosePhoto(ctx, ada, first.ID, true); err != nil {
		t.Fatal(err)
	}
	first.Closing = true
	order(second, third, first)
	if _, err := svc.ClosePhoto(ctx, ada, second.ID, true); err != nil {
		t.Fatal(err)
	}
	first.Closing, second.Closing = false, true
	order(first, third, second)
	if _, err := svc.ClosePhoto(ctx, ada, second.ID, false); err != nil {
		t.Fatal(err)
	}
	second.Closing = false
	order(first, second, third)
}
