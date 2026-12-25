package notifications_test

import (
	"context"
	"testing"
	"time"

	"github.com/google/uuid"

	"github.com/falola13/amorae/apps/api/internal/modules/notifications"
	"github.com/falola13/amorae/apps/api/internal/platform/database/dbtest"
)

func TestPostgresRepository_Birthdays(t *testing.T) {
	db := dbtest.New(t)
	ctx := context.Background()
	repo := notifications.NewPostgresRepository(db)
	coupleID, a, b := pair(t, db)

	exec := func(sql string, args ...any) {
		t.Helper()
		if _, err := db.Q(ctx).Exec(ctx, sql, args...); err != nil {
			t.Fatalf("%s: %v", sql, err)
		}
	}
	exec(`UPDATE users SET birth_month = 2, birth_day = 29 WHERE id = $1`, b)
	// A past year's letter and this one's.
	for _, d := range []string{"2026-02-28", "2027-02-28"} {
		exec(`INSERT INTO birthday_letters (id, couple_id, author_id, recipient_id, opens_on, text)
		      VALUES ($1, $2, $3, $4, $5, 'Hello')`, uuid.New(), coupleID, a, b, d)
	}

	got, err := repo.Birthdays(ctx, time.Date(2027, 2, 20, 12, 0, 0, 0, time.UTC))
	if err != nil {
		t.Fatalf("Birthdays: %v", err)
	}
	var found *notifications.BirthdayCandidate
	for i := range got {
		switch got[i].UserID {
		case b:
			found = &got[i]
		case a:
			t.Error("Ada has no birthday saved and was returned")
		}
	}
	if found == nil {
		t.Fatal("Bo was not returned")
	}
	if found.PartnerID != a || found.Date.Month() != time.February || found.Date.Day() != 29 {
		t.Errorf("candidate = %+v", found)
	}
	if len(found.LetterDates) != 1 || found.LetterDates[0].Format(time.DateOnly) != "2027-02-28" {
		t.Errorf("letter dates = %v, want this year's alone", found.LetterDates)
	}

	day, err := repo.NudgeDay(ctx, b)
	if err != nil {
		t.Fatalf("NudgeDay: %v", err)
	}
	if day.Birthday == nil || day.Birthday.Day() != 29 || day.Started != nil || day.Timezone != "UTC" {
		t.Errorf("day = %+v", day)
	}
}
