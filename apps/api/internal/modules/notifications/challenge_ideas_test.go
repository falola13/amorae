package notifications

import (
	"context"
	"testing"
	"time"

	"github.com/google/uuid"
)

// An idea keeps quiet for three hours after any push, and is dropped rather
// than held when it does. Nothing else is touched by that rule.
func TestBudget_IdeaKeepsQuietAfterAnyPush(t *testing.T) {
	now := at("12:00")
	b := Budget{Timezone: "UTC", LastSentAt: now.Add(-2*time.Hour - 59*time.Minute)}

	send, keep, why := b.Allows(KindChallengeIdea, now)
	if send || keep || why != "recent_push" {
		t.Errorf("idea 2h59m after a push: send=%v keep=%v why=%q", send, keep, why)
	}
	if send, _, _ := b.Allows(KindChallengeProposed, now); !send {
		t.Error("the rule caught a kind that is not an idea")
	}

	b.LastSentAt = now.Add(-3 * time.Hour)
	if send, _, why := b.Allows(KindChallengeIdea, now); !send {
		t.Errorf("idea three hours after a push was refused: %q", why)
	}
	if send, _, _ := (Budget{Timezone: "UTC"}).Allows(KindChallengeIdea, now); !send {
		t.Error("idea to somebody never pushed was refused")
	}
	// Quiet hours still apply, and it is not kept for the morning.
	night := Budget{Timezone: "UTC", Prefs: Preferences{QuietFrom: "11:00", QuietTo: "13:00"}}
	if send, keep, _ := night.Allows(KindChallengeIdea, now); send || keep {
		t.Errorf("idea in quiet hours: send=%v keep=%v", send, keep)
	}
}

func TestForIdea(t *testing.T) {
	made := at("12:00")
	c := IdeaCandidate{UserID: uuid.New(), SuggestionID: uuid.New(), Title: "Eight glasses a day",
		CreatedAt: made, Prefs: Preferences{ChallengeIdeas: true}}

	n, ok := ForIdea(c, made.Add(time.Minute))
	if !ok || n.Kind != KindChallengeIdea || n.Key != c.SuggestionID.String() ||
		n.Message.Title != "An idea for you two" || n.Message.Body != "Eight glasses a day" || n.Message.Path != "/" {
		t.Errorf("idea = %+v, %v", n, ok)
	}
	if _, ok := ForIdea(c, made.Add(ideaPingWindow)); ok {
		t.Error("announced after its window: it would land at a time nobody chose")
	}
	c.Prefs.ChallengeIdeas = false
	if _, ok := ForIdea(c, made.Add(time.Minute)); ok {
		t.Error("announced to somebody who turned ideas off")
	}
}

// An idea due in the same pass as another push to the same person is not
// sent: the push earlier in the pass counts as the recent one.
func TestTick_IdeaStepsAsideForAnotherPush(t *testing.T) {
	repo := newFakeRepo()
	repo.subs = []Subscription{{Endpoint: "https://push.test/a", P256dh: "k", Auth: "a"}}
	me, other := uuid.New(), uuid.New()
	now := at("12:00")
	repo.bothMarked = []BothMarkedCandidate{{
		UserID: me, ChallengeID: uuid.New(), Title: "Seven days", Day: 1, Days: 7,
		Prefs: Preferences{Together: true},
	}}
	idea := uuid.New()
	for _, who := range []uuid.UUID{me, other} {
		repo.ideas = append(repo.ideas, IdeaCandidate{UserID: who, SuggestionID: idea, Title: "Walk",
			CreatedAt: now.Add(-time.Minute), Prefs: Preferences{ChallengeIdeas: true}})
	}

	sender := &fakeSender{}
	w := NewWorker(repo, sender, func() time.Time { return now }, quietLog())
	if _, err := w.Tick(t.Context()); err != nil {
		t.Fatal(err)
	}
	ideas := 0
	for _, m := range sender.sent {
		if m.Tag == KindChallengeIdea {
			ideas++
		}
	}
	if ideas != 1 {
		t.Errorf("%d idea pushes, want 1 — to the partner who had nothing else", ideas)
	}
	if repo.claimed[me.String()+KindChallengeIdea+idea.String()] {
		t.Error("the stepped-aside idea was claimed")
	}

	if n := countClaims(repo, other, KindChallengeIdea); n != 1 {
		t.Errorf("partner's idea claims = %d, want 1", n)
	}
}

func countClaims(f *fakeRepo, user uuid.UUID, kind string) int {
	n := 0
	for k := range f.claimed {
		if len(k) > len(user.String())+len(kind) && k[:len(user.String())+len(kind)] == user.String()+kind {
			n++
		}
	}
	return n
}

// An answer to a proposal goes to the inbox only: nothing is pushed, and it
// spends nothing from the day's allowance.
func TestTick_AnswerIsInboxOnly(t *testing.T) {
	repo := newFakeRepo()
	repo.budget = Budget{Prefs: Preferences{DailyCap: 1}, Timezone: "UTC"}
	repo.subs = []Subscription{{Endpoint: "https://push.test/a", P256dh: "k", Auth: "a"}}
	proposer, partner := uuid.New(), uuid.New()
	now := at("12:00")
	repo.written = []WrittenCandidate{
		{UserID: proposer, AuthorID: partner, AuthorName: "Bo", ItemID: uuid.New(), Subject: "Walk",
			Kind: KindChallengeAccepted, WrittenAt: now.Add(-time.Minute), Timezone: "UTC",
			StartsOn: now.Truncate(24 * time.Hour), Prefs: Preferences{PartnerChallenges: true}},
		{UserID: proposer, AuthorID: partner, AuthorName: "Bo", ItemID: uuid.New(), Subject: "Read",
			Kind: KindChallengeProposed, Days: 7, WrittenAt: now.Add(-time.Minute), Timezone: "UTC",
			Prefs: Preferences{PartnerChallenges: true}},
	}

	sender := &fakeSender{}
	w := NewWorker(repo, sender, func() time.Time { return now }, quietLog())
	sent, err := w.Tick(context.Background())
	if err != nil {
		t.Fatal(err)
	}
	// The cap is one, and the proposal still got it: the answer spent none.
	if sent != 1 || len(sender.sent) != 1 || sender.sent[0].Tag != KindChallengeProposed {
		t.Fatalf("sent %d: %+v", sent, sender.sent)
	}
	if got := sender.sent[0]; got.Title != "Bo wants to try “Read”" || got.Body != "7 days. Tap to say yes or not now." {
		t.Errorf("proposal copy = %q / %q", got.Title, got.Body)
	}
	var answer *Notification
	for i := range repo.inbox {
		if repo.inbox[i].Kind == KindChallengeAccepted {
			answer = &repo.inbox[i]
		}
	}
	if answer == nil || answer.Message.Title != "Bo said yes to “Walk”" {
		t.Errorf("inbox = %+v", repo.inbox)
	}
}

// A declined answer reads as gently as it can.
func TestForWritten_Declined(t *testing.T) {
	now := at("12:00")
	n, ok := ForWritten(WrittenCandidate{UserID: uuid.New(), AuthorID: uuid.New(), AuthorName: "Bo",
		ItemID: uuid.New(), Subject: "Walk", Kind: KindChallengeDeclined, WrittenAt: now,
		Prefs: Preferences{PartnerChallenges: true}}, now)
	if !ok || n.Message.Title != "Bo said not now to “Walk”" || !InboxOnly(n.Kind) {
		t.Errorf("declined = %+v, %v", n, ok)
	}
}

// The worker wakes for whatever its chores say is next.
func TestNextDue_ConsidersChores(t *testing.T) {
	now := at("12:00")
	soon := now.Add(20 * time.Minute)
	if got := nextDueFrom(now, seen{chores: []time.Time{soon}}); !got.Equal(soon) {
		t.Errorf("next due = %s, want %s", got, soon)
	}
}

type fakeChore struct {
	ran  int
	next time.Time
}

func (c *fakeChore) Run(context.Context, time.Time) (time.Time, error) {
	c.ran++
	return c.next, nil
}

// A chore runs on every pass, before anything is decided.
func TestTick_RunsChores(t *testing.T) {
	repo := newFakeRepo()
	now := at("12:00")
	chore := &fakeChore{next: now.Add(time.Hour)}
	w := NewWorker(repo, &fakeSender{}, func() time.Time { return now }, quietLog())
	w.AddChore(chore)
	if _, err := w.Tick(context.Background()); err != nil {
		t.Fatal(err)
	}
	if chore.ran != 1 || !w.NextDue().Equal(now.Add(time.Hour)) {
		t.Errorf("ran %d, next due %s", chore.ran, w.NextDue())
	}
}
