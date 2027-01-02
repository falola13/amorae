package notifications_test

import (
	"context"
	"sync"
	"testing"
	"time"

	"github.com/google/uuid"

	"github.com/falola13/amorae/apps/api/internal/modules/notifications"
	"github.com/falola13/amorae/apps/api/internal/platform/database/dbtest"
)

func TestPostgresRepository_StudioReleases(t *testing.T) {
	db := dbtest.New(t)
	ctx := context.Background()
	repo := notifications.NewPostgresRepository(db)
	coupleID, a, b := pair(t, db)
	now := time.Date(2027, 2, 7, 7, 0, 0, 0, time.UTC)
	exec := func(sql string, args ...any) {
		t.Helper()
		if _, err := db.Q(ctx).Exec(ctx, sql, args...); err != nil {
			t.Fatalf("%s: %v", sql, err)
		}
	}
	experience := uuid.New()
	exec(`INSERT INTO studio_experiences (id, couple_id, creator_id, recipient_id, state, published_revision, schema_version, draft,
			event_date, timezone, discovery_at, final_at, created_at, updated_at)
		VALUES ($1, $2, $3, $4, 'published', 1, 1, '{}', '2027-02-14', 'Africa/Lagos', $5, $5, $5, $5)`, experience, coupleID, a, b, now)
	add := func(at time.Time, notify, cancelled bool) uuid.UUID {
		t.Helper()
		id := uuid.New()
		var gone *time.Time
		if cancelled {
			gone = &now
		}
		exec(`INSERT INTO studio_releases (experience_id, id, published_revision, position, opens_at, local_date, local_time, utc_offset_minutes,
				label, presentation_version, theme, scenes, blocks, notify, cancelled_at, created_at)
			VALUES ($1, $2, 1, 0, $3, '2027-02-07', '08:00', 60, 'A note', 1, '{}', '[]', '[]', $4, $5, $3)`, experience, id, at, notify, gone)
		return id
	}
	due := add(now, true, false)
	soon := add(now.Add(time.Hour), true, false)
	add(now, false, false)
	add(now, true, true)
	add(now.Add(-7*time.Hour), true, false)

	mine := func() (ids []uuid.UUID) {
		t.Helper()
		got, err := repo.StudioReleases(ctx, now)
		if err != nil {
			t.Fatal(err)
		}
		for _, c := range got {
			if c.RecipientID == b {
				ids = append(ids, c.ReleaseID)
			}
		}
		return ids
	}
	if got := mine(); len(got) != 2 || got[0] != due || got[1] != soon {
		t.Fatalf("got %v", got)
	}

	// Ten workers at once: one is told yes, and the chapter still ahead is never claimed.
	var wg sync.WaitGroup
	var mu sync.Mutex
	won := 0
	for range 10 {
		wg.Add(1)
		go func() {
			defer wg.Done()
			ok, err := repo.ClaimStudioReleases(ctx, b, []uuid.UUID{due, soon}, now)
			mu.Lock()
			defer mu.Unlock()
			if err != nil {
				t.Error(err)
			} else if ok {
				won++
			}
		}()
	}
	wg.Wait()
	if got := mine(); won != 1 || len(got) != 1 || got[0] != soon {
		t.Errorf("%d claims won, %v left", won, got)
	}
	if err := repo.ReleaseStudioClaim(ctx, b, []uuid.UUID{due}, now); err != nil {
		t.Fatal(err)
	}
	if got := mine(); len(got) != 2 {
		t.Errorf("after giving it back: %v", got)
	}

	// Parted between looking and sending.
	exec(`UPDATE couple_members SET ended_at = $2 WHERE couple_id = $1`, coupleID, now)
	if ok, err := repo.ClaimStudioReleases(ctx, b, []uuid.UUID{due}, now); ok || err != nil {
		t.Errorf("claimed after they parted: %v %v", ok, err)
	}
	if got := mine(); len(got) != 0 {
		t.Errorf("still told of %v", got)
	}
}
