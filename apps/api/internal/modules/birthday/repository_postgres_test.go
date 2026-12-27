package birthday_test

import (
	"context"
	"errors"
	"testing"
	"time"

	"github.com/google/uuid"

	"github.com/falola13/amorae/apps/api/internal/modules/anniversary"
	"github.com/falola13/amorae/apps/api/internal/modules/birthday"
	"github.com/falola13/amorae/apps/api/internal/platform/apperr"
	"github.com/falola13/amorae/apps/api/internal/platform/database"
	"github.com/falola13/amorae/apps/api/internal/platform/database/dbtest"
)

type fixedCouple struct{ coupleID uuid.UUID }

func (f fixedCouple) CoupleFor(context.Context, uuid.UUID) (uuid.UUID, error) {
	return f.coupleID, nil
}

// pair is Ada and Ben in Lagos; only Ben has a birthday saved, 10 March 1996.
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
	exec(`UPDATE users SET birth_month = 3, birth_day = 10, birth_year = 1996 WHERE id = $1`, ben)
	exec(`INSERT INTO couples (id, name, timezone, created_by, created_at, updated_at)
	      VALUES ($1, 'Ada & Ben', 'Africa/Lagos', $2, $3, $3)`, coupleID, ada, now)
	for _, id := range []uuid.UUID{ada, ben} {
		exec(`INSERT INTO couple_members (id, couple_id, user_id, joined_at) VALUES ($1, $2, $3, $4)`,
			uuid.New(), coupleID, id, now)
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

func TestService_TheLetterIsSealedUntilTheDay(t *testing.T) {
	db := dbtest.New(t)
	ctx := context.Background()
	coupleID, ada, ben := pair(t, db)

	clock := time.Date(2027, 2, 20, 12, 0, 0, 0, time.UTC)
	svc := birthday.NewService(birthday.NewPostgresRepository(db), anniversary.NewPostgresRepository(db),
		fixedCouple{coupleID}, nil, func() time.Time { return clock })

	// 18 days out.
	if _, err := svc.Write(ctx, ada, "Too soon"); code(err) != "too_early" {
		t.Errorf("err = %v, want too_early", err)
	}
	// Ada has no birthday saved for Ben to write to.
	if _, err := svc.Write(ctx, ben, "Hello"); code(err) != "no_birthday" {
		t.Errorf("err = %v, want no_birthday", err)
	}

	clock = time.Date(2027, 3, 9, 11, 0, 0, 0, time.UTC)
	for _, text := range []string{"Happy birthday.", "Happy birthday, you."} {
		if _, err := svc.Write(ctx, ada, text); err != nil {
			t.Fatalf("Ada writing: %v", err)
		}
	}

	v, err := svc.Get(ctx, ben)
	if err != nil {
		t.Fatalf("Ben reading: %v", err)
	}
	if v.Mine == nil || v.Mine.Letter != nil || !v.Mine.LetterSealed || len(v.Mine.Past) != 0 {
		t.Fatalf("Ben the day before: %+v", v.Mine)
	}
	if v.Mine.Writable || v.Mine.Year != nil || v.Partner != nil {
		t.Errorf("writable %v, year %v, partner %+v", v.Mine.Writable, v.Mine.Year, v.Partner)
	}

	v, err = svc.Get(ctx, ada)
	if err != nil {
		t.Fatalf("Ada reading: %v", err)
	}
	if v.Mine != nil || v.Partner == nil || v.Partner.Letter == nil ||
		v.Partner.Letter.Text != "Happy birthday, you." || !v.Partner.Writable {
		t.Fatalf("Ada the day before: %+v", v.Partner)
	}

	// 23:30 UTC on the 9th is already the 10th in Lagos.
	clock = time.Date(2027, 3, 9, 23, 30, 0, 0, time.UTC)
	v, err = svc.Get(ctx, ben)
	if err != nil {
		t.Fatalf("Ben on the day: %v", err)
	}
	if v.Mine.Letter == nil || v.Mine.LetterSealed || v.Mine.Occasion.DaysUntil != 0 || *v.Mine.Occasion.Turning != 31 {
		t.Fatalf("on the day: %+v", v.Mine)
	}
	if v.Mine.Year == nil || v.Mine.Year.From.Format(time.DateOnly) != "2026-03-10" ||
		v.Mine.Year.To.Format(time.DateOnly) != "2027-03-10" {
		t.Errorf("year = %+v", v.Mine.Year)
	}
	if _, err := svc.Write(ctx, ada, "One more thing"); code(err) != "letter_open" {
		t.Errorf("err = %v, want letter_open", err)
	}

	// The day after, it is a past letter, for both of them.
	clock = time.Date(2027, 3, 11, 9, 0, 0, 0, time.UTC)
	v, err = svc.Get(ctx, ben)
	if err != nil {
		t.Fatalf("Ben after: %v", err)
	}
	if v.Mine.Letter != nil || len(v.Mine.Past) != 1 || v.Mine.Year != nil {
		t.Errorf("after: %+v", v.Mine)
	}
	v, err = svc.Get(ctx, ada)
	if err != nil {
		t.Fatalf("Ada after: %v", err)
	}
	if len(v.Partner.Past) != 1 || v.Partner.Letter != nil {
		t.Errorf("Ada after: %+v", v.Partner)
	}
}

func TestPostgresRepository_Surprises(t *testing.T) {
	db := dbtest.New(t)
	ctx := context.Background()
	coupleID, ada, ben := pair(t, db)
	repo := birthday.NewPostgresRepository(db)

	now := time.Date(2027, 3, 1, 12, 0, 0, 0, time.UTC)
	day := time.Date(2027, 3, 10, 0, 0, 0, 0, time.UTC)
	note := birthday.Surprise{
		CoupleID: coupleID, AuthorID: ada, RecipientID: ben, Birthday: day,
		Kind: birthday.KindNote, OpensAt: time.Date(2027, 3, 5, 6, 0, 0, 0, time.UTC), Text: "One",
	}
	kept, err := repo.AddSurprise(ctx, note, now)
	if err != nil {
		t.Fatalf("adding: %v", err)
	}
	if _, err := repo.AddSurprise(ctx, note, now); code(err) != "date_taken" {
		t.Errorf("err = %v, want date_taken", err)
	}
	all, err := repo.Surprises(ctx, coupleID, ben, day)
	if err != nil || len(all) != 1 || all[0].ID != kept.ID || all[0].OpenedAt != nil || !all[0].Birthday.Equal(day) {
		t.Fatalf("listing: %+v %v", all, err)
	}
	if _, err := repo.Surprise(ctx, uuid.New(), kept.ID); code(err) != "not_found" {
		t.Errorf("another couple: %v", err)
	}
	if _, err := repo.OpenSurprise(ctx, kept.ID, now); code(err) != "not_found" {
		t.Errorf("opened early: %v", err)
	}
	// Once open it can be neither changed nor removed.
	later := note.OpensAt.Add(time.Minute)
	if _, err := repo.ChangeSurprise(ctx, kept, later); code(err) != "already_open" {
		t.Errorf("changed: %v", err)
	}
	if err := repo.RemoveSurprise(ctx, kept.ID, later); code(err) != "already_open" {
		t.Errorf("removed: %v", err)
	}
}
