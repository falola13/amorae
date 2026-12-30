package newyear_test

import (
	"context"
	"errors"
	"testing"
	"time"

	"github.com/google/uuid"

	"github.com/falola13/amorae/apps/api/internal/modules/newyear"
	"github.com/falola13/amorae/apps/api/internal/platform/apperr"
	"github.com/falola13/amorae/apps/api/internal/platform/database"
	"github.com/falola13/amorae/apps/api/internal/platform/database/dbtest"
)

type fixedCouple struct{ coupleID uuid.UUID }

func (f fixedCouple) CoupleFor(context.Context, uuid.UUID) (uuid.UUID, error) { return f.coupleID, nil }

type poked struct{ times int }

func (p *poked) Poke() { p.times++ }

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

func code(err error) string {
	var e *apperr.Error
	if errors.As(err, &e) {
		return e.Code
	}
	return ""
}

func TestService_LettersAreSealedUntilNewYearsDay(t *testing.T) {
	db := dbtest.New(t)
	ctx := context.Background()
	coupleID, ada, ben := pair(t, db)

	// The evening of 30 December in Lagos.
	clock := time.Date(2026, 12, 30, 19, 0, 0, 0, time.UTC)
	poker := &poked{}
	svc := newyear.NewService(newyear.NewPostgresRepository(db), fixedCouple{coupleID}, func() time.Time { return clock }, poker)

	if _, err := svc.Write(ctx, ada, "SEALED: what I hope for us."); err != nil {
		t.Fatalf("Ada writing: %v", err)
	}
	// Writing again replaces it rather than adding a second.
	if _, err := svc.Write(ctx, ada, "  SEALED: what I hope for us, said better.  "); err != nil {
		t.Fatalf("Ada rewriting: %v", err)
	}
	if poker.times != 2 {
		t.Errorf("the worker was poked %d times, want once a keeping", poker.times)
	}

	mine, err := svc.Get(ctx, ada)
	if err != nil {
		t.Fatalf("Ada looking: %v", err)
	}
	if mine.Season == nil || mine.Season.Year != 2027 || mine.Season.DaysUntil != 2 {
		t.Fatalf("season = %+v", mine.Season)
	}
	if mine.Mine == nil || mine.Mine.Text != "SEALED: what I hope for us, said better." {
		t.Errorf("Ada's own letter = %+v", mine.Mine)
	}
	if mine.Theirs != nil || mine.TheirsSealed {
		t.Errorf("Ben has written nothing, yet theirs = %+v, sealed = %v", mine.Theirs, mine.TheirsSealed)
	}

	theirs, err := svc.Get(ctx, ben)
	if err != nil {
		t.Fatalf("Ben looking: %v", err)
	}
	if theirs.Theirs != nil || !theirs.TheirsSealed || theirs.Mine != nil || len(theirs.Past) != 0 {
		t.Errorf("before the day Ben sees %+v", theirs)
	}

	// 23:30 on New Year's Eve in Lagos is still sealed; half an hour later it is not.
	clock = time.Date(2026, 12, 31, 22, 30, 0, 0, time.UTC)
	if v, _ := svc.Get(ctx, ben); v.Theirs != nil || !v.TheirsSealed {
		t.Errorf("half an hour early Ben sees %+v", v)
	}
	clock = time.Date(2026, 12, 31, 23, 0, 0, 0, time.UTC)
	v, err := svc.Get(ctx, ben)
	if err != nil {
		t.Fatalf("Ben on the day: %v", err)
	}
	if v.Theirs == nil || v.Theirs.Text != "SEALED: what I hope for us, said better." || v.TheirsSealed {
		t.Errorf("on the day Ben sees %+v", v)
	}

	// Ben was late: his is written on the 3rd and can be read at once.
	clock = time.Date(2027, 1, 3, 9, 0, 0, 0, time.UTC)
	if _, err := svc.Write(ctx, ben, "Late, and meant."); err != nil {
		t.Fatalf("Ben writing late: %v", err)
	}
	if v, _ := svc.Get(ctx, ada); v.Theirs == nil || v.Theirs.Text != "Late, and meant." {
		t.Errorf("Ada sees %+v", v)
	}

	// Once the season is over, neither can be changed and both are kept.
	clock = time.Date(2027, 1, 15, 9, 0, 0, 0, time.UTC)
	if _, err := svc.Write(ctx, ada, "A change of mind."); code(err) != "not_now" {
		t.Errorf("writing after the season: %v", err)
	}
	after, err := svc.Get(ctx, ada)
	if err != nil {
		t.Fatalf("Ada afterwards: %v", err)
	}
	if after.Season != nil || after.Mine != nil || len(after.Past) != 2 {
		t.Errorf("afterwards Ada sees %+v", after)
	}

	// The next December is a new letter, and last year's stay as they were.
	clock = time.Date(2027, 12, 27, 9, 0, 0, 0, time.UTC)
	if _, err := svc.Write(ctx, ada, "SEALED: for 2028."); err != nil {
		t.Fatalf("Ada the next year: %v", err)
	}
	next, err := svc.Get(ctx, ben)
	if err != nil {
		t.Fatalf("Ben the next year: %v", err)
	}
	if next.Season == nil || next.Season.Year != 2028 || !next.TheirsSealed || next.Theirs != nil || len(next.Past) != 2 {
		t.Errorf("the next year Ben sees %+v", next)
	}
	for _, l := range next.Past {
		if l.Text == "SEALED: for 2028." {
			t.Error("a sealed letter was handed over among the past ones")
		}
	}
}

func TestService_ALetterNeedsWordsAndItsSeason(t *testing.T) {
	db := dbtest.New(t)
	ctx := context.Background()
	coupleID, ada, _ := pair(t, db)
	clock := time.Date(2026, 12, 30, 19, 0, 0, 0, time.UTC)
	svc := newyear.NewService(newyear.NewPostgresRepository(db), fixedCouple{coupleID}, func() time.Time { return clock }, nil)

	if _, err := svc.Write(ctx, ada, "   "); code(err) != "validation_failed" {
		t.Errorf("an empty letter: %v", err)
	}
	clock = time.Date(2026, 12, 25, 12, 0, 0, 0, time.UTC)
	if _, err := svc.Write(ctx, ada, "Too soon."); code(err) != "not_now" {
		t.Errorf("writing on Christmas Day: %v", err)
	}
	v, err := svc.Get(ctx, ada)
	if err != nil {
		t.Fatalf("looking outside the season: %v", err)
	}
	if v.Season != nil || v.Mine != nil || len(v.Past) != 0 {
		t.Errorf("outside the season Ada sees %+v", v)
	}
}
