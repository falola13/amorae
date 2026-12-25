package notifications

import (
	"testing"
	"time"

	"github.com/google/uuid"
)

func TestWorker_BirthdaySurprise(t *testing.T) {
	opens := time.Date(2027, 3, 10, 19, 0, 0, 0, time.UTC)
	moment := SurpriseCandidate{
		ID: uuid.New(), RecipientID: uuid.New(), Kind: "moment", PartnerName: "Ada Example",
		Birthday: time.Date(2027, 3, 10, 0, 0, 0, 0, time.UTC), OpensAt: opens,
		Timezone: "UTC", Prefs: Preferences{ImportantDates: true},
	}
	run := func(t *testing.T, repo *fakeRepo, now time.Time) (int, *fakeSender) {
		t.Helper()
		sender := &fakeSender{}
		sent, err := NewWorker(repo, sender, func() time.Time { return now }, quietLog()).Tick(t.Context())
		if err != nil {
			t.Fatal(err)
		}
		return sent, sender
	}
	with := func(c SurpriseCandidate) *fakeRepo {
		repo := newFakeRepo()
		repo.subs = []Subscription{{Endpoint: "https://push.example.com/a"}}
		repo.surprises = []SurpriseCandidate{c}
		return repo
	}

	t.Run("fires once, through quiet hours and a spent cap", func(t *testing.T) {
		repo := with(moment)
		repo.budget = Budget{
			Prefs:    Preferences{QuietFrom: "18:00", QuietTo: "08:00", DailyCap: 1},
			Timezone: "UTC", SentToday: 5, LastSentAt: opens,
		}
		sent, sender := run(t, repo, opens)
		if sent != 1 || len(sender.sent) != 1 {
			t.Fatalf("sent %d, %+v", sent, sender.sent)
		}
		m := sender.sent[0]
		if m.Title != "Ada" || m.Body != "Something just opened for you." || m.Path != "/together/birthday" {
			t.Errorf("message = %+v", m)
		}
		if sent, _ := run(t, repo, opens.Add(5*time.Minute)); sent != 0 {
			t.Errorf("sent again: %d", sent)
		}
	})

	t.Run("not before it opens, and the next pass is booked for then", func(t *testing.T) {
		repo := with(moment)
		w := NewWorker(repo, &fakeSender{}, func() time.Time { return opens.Add(-time.Hour) }, quietLog())
		if sent, err := w.Tick(t.Context()); err != nil || sent != 0 || repo.notified[moment.ID] {
			t.Fatalf("sent %d, %v", sent, err)
		}
		if !w.NextDue().Equal(opens) {
			t.Errorf("next due = %v", w.NextDue())
		}
	})

	t.Run("not stale", func(t *testing.T) {
		if sent, _ := run(t, with(moment), opens.Add(surpriseGrace)); sent != 0 {
			t.Errorf("sent %d", sent)
		}
	})

	t.Run("switched off is not sent", func(t *testing.T) {
		off := moment
		off.Prefs = Preferences{}
		if sent, _ := run(t, with(off), opens); sent != 0 {
			t.Errorf("sent %d", sent)
		}
	})

	t.Run("a note counts the days", func(t *testing.T) {
		note := moment
		note.Kind = "note"
		for day, want := range map[int]string{7: "3 days to your birthday.", 9: "Tomorrow is your birthday."} {
			note.OpensAt = time.Date(2027, 3, day, 7, 0, 0, 0, time.UTC)
			n, ok := ForSurprise(note, note.OpensAt)
			if !ok || n.Message.Title != "A note from Ada" || n.Message.Body != want || n.Message.Path != "/" {
				t.Errorf("%d March: %v %+v", day, ok, n.Message)
			}
		}
	})

	t.Run("never for a reason", func(t *testing.T) {
		reason := moment
		reason.Kind = "reason"
		if _, ok := ForSurprise(reason, opens); ok {
			t.Error("a reason pinged")
		}
	})
}
