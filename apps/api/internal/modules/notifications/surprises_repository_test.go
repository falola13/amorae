package notifications_test

import (
	"context"
	"testing"
	"time"

	"github.com/google/uuid"

	"github.com/falola13/amorae/apps/api/internal/modules/notifications"
	"github.com/falola13/amorae/apps/api/internal/platform/database/dbtest"
)

func TestPostgresRepository_Surprises(t *testing.T) {
	db := dbtest.New(t)
	ctx := context.Background()
	repo := notifications.NewPostgresRepository(db)
	coupleID, a, b := pair(t, db)
	now := time.Date(2027, 3, 10, 12, 0, 0, 0, time.UTC)
	setBirthday := func(month, day int) {
		t.Helper()
		if _, err := db.Q(ctx).Exec(ctx,
			`UPDATE users SET birth_month = $2, birth_day = $3 WHERE id = $1`, b, month, day); err != nil {
			t.Fatalf("birthday: %v", err)
		}
	}
	setBirthday(3, 10)

	add := func(kind string, at time.Time) uuid.UUID {
		t.Helper()
		id := uuid.New()
		if _, err := db.Q(ctx).Exec(ctx, `
			INSERT INTO birthday_surprises (id, couple_id, author_id, recipient_id, birthday, kind, opens_at, text)
			VALUES ($1, $2, $3, $4, '2027-03-10', $5, $6, 'Hello')
		`, id, coupleID, a, b, kind, at); err != nil {
			t.Fatalf("insert: %v", err)
		}
		return id
	}
	due := add("moment", now.Add(-time.Minute))
	soon := add("moment", now.Add(time.Hour))
	add("moment", now.Add(-7*time.Hour))
	add("moment", now.Add(5*time.Hour))
	add("reason", now.Add(-time.Minute))

	// Other tests share the database, so only this pair's rows are looked at.
	mine := func() []uuid.UUID {
		t.Helper()
		got, err := repo.Surprises(ctx, now)
		if err != nil {
			t.Fatalf("Surprises: %v", err)
		}
		var ids []uuid.UUID
		for _, c := range got {
			if c.RecipientID != b {
				continue
			}
			if c.PartnerName != "Ada" || !c.Prefs.ImportantDates {
				t.Errorf("candidate = %+v", c)
			}
			ids = append(ids, c.ID)
		}
		return ids
	}
	if got := mine(); len(got) != 2 || got[0] != due || got[1] != soon {
		t.Fatalf("got %v", got)
	}
	if err := repo.MarkSurpriseNotified(ctx, due, now); err != nil {
		t.Fatal(err)
	}
	if got := mine(); len(got) != 1 || got[0] != soon {
		t.Errorf("after marking: %v", got)
	}
	// Written for a birthday they no longer have: nothing pings.
	setBirthday(4, 2)
	if got := mine(); len(got) != 0 {
		t.Errorf("after the birthday moved: %v", got)
	}
}
