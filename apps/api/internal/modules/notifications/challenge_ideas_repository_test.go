package notifications_test

import (
	"context"
	"testing"
	"time"

	"github.com/google/uuid"

	"github.com/falola13/amorae/apps/api/internal/modules/notifications"
	"github.com/falola13/amorae/apps/api/internal/platform/database/dbtest"
)

// A proposal reaches the partner as challenge_proposed with its length, and
// never also as challenge_started; the answer goes back to whoever asked.
func TestPostgresRepository_RecentlyWritten_Proposals(t *testing.T) {
	db := dbtest.New(t)
	repo := notifications.NewPostgresRepository(db)
	coupleID, a, b := pair(t, db)
	ctx := context.Background()
	now := time.Now().UTC().Truncate(time.Microsecond)

	id, _ := startedChallenge(t, db, coupleID, a, "together", 0)
	if _, err := db.Q(ctx).Exec(ctx, `
		UPDATE challenges SET status = 'proposed', proposed_at = $2, ai = true WHERE id = $1
	`, id, now); err != nil {
		t.Fatal(err)
	}
	got := writtenFor(t, repo, id)
	if len(got) != 1 || got[0].Kind != notifications.KindChallengeProposed || got[0].UserID != b ||
		got[0].AuthorName != "Ada" || got[0].Days != 3 || got[0].Subject != "Three days" {
		t.Fatalf("proposal candidates = %+v", got)
	}

	if _, err := db.Q(ctx).Exec(ctx, `
		UPDATE challenges SET status = 'active', response = 'accepted', responded_by = $2, responded_at = $3
		WHERE id = $1
	`, id, b, now); err != nil {
		t.Fatal(err)
	}
	got = writtenFor(t, repo, id)
	if len(got) != 1 || got[0].Kind != notifications.KindChallengeAccepted || got[0].UserID != a || got[0].AuthorName != "Bo" {
		t.Fatalf("answer candidates = %+v", got)
	}
}

// A fresh scheduled idea is a candidate for each of them who has not waved it
// away; an asked-for one is nobody's news.
func TestPostgresRepository_FreshIdeas(t *testing.T) {
	db := dbtest.New(t)
	repo := notifications.NewPostgresRepository(db)
	coupleID, a, b := pair(t, db)
	ctx := context.Background()
	now := time.Now().UTC().Truncate(time.Microsecond)

	idea := uuid.New()
	if _, err := db.Q(ctx).Exec(ctx, `
		INSERT INTO challenge_suggestions (id, couple_id, title, why, category, kind, days, measure, prompts,
		                                   source, created_at, updated_at, expires_at)
		VALUES ($1, $2, 'Walk', 'Air.', 'fitness', 'together', 5, 'check', ARRAY['Walk.'], 'scheduled', $3, $3, $4)
	`, idea, coupleID, now, now.Add(72*time.Hour)); err != nil {
		t.Fatal(err)
	}
	if _, err := db.Q(ctx).Exec(ctx, `
		INSERT INTO challenge_suggestion_dismissals (suggestion_id, user_id) VALUES ($1, $2)
	`, idea, a); err != nil {
		t.Fatal(err)
	}
	all, err := repo.FreshIdeas(ctx, now.Add(-time.Minute), now)
	if err != nil {
		t.Fatal(err)
	}
	var mine []notifications.IdeaCandidate
	for _, c := range all {
		if c.SuggestionID == idea {
			mine = append(mine, c)
		}
	}
	if len(mine) != 1 || mine[0].UserID != b || mine[0].Title != "Walk" || !mine[0].Prefs.ChallengeIdeas {
		t.Errorf("candidates = %+v", mine)
	}
}

// What was last pushed, for the idea's quiet gap — and an inbox-only answer,
// never pushed, counts for neither that nor the day's allowance.
func TestPostgresRepository_BudgetFor_LastPush(t *testing.T) {
	db := dbtest.New(t)
	repo := notifications.NewPostgresRepository(db)
	_, a, _ := pair(t, db)
	ctx := context.Background()
	now := time.Now().UTC().Truncate(time.Microsecond)

	if b, err := repo.BudgetFor(ctx, a, now); err != nil || !b.LastSentAt.IsZero() {
		t.Fatalf("never pushed: %+v, %v", b, err)
	}
	pushed := now.Add(-time.Minute)
	if _, err := repo.ClaimSend(ctx, a, notifications.KindChallengeStarted, "x", pushed); err != nil {
		t.Fatal(err)
	}
	if _, err := repo.ClaimSend(ctx, a, notifications.KindChallengeAccepted, "y", now); err != nil {
		t.Fatal(err)
	}
	b, err := repo.BudgetFor(ctx, a, now)
	if err != nil {
		t.Fatal(err)
	}
	if !b.LastSentAt.Equal(pushed) || b.SentToday != 1 {
		t.Errorf("budget = last %s sent today %d; want %s and 1", b.LastSentAt, b.SentToday, pushed)
	}
}
