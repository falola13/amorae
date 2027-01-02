package notifications

import (
	"strings"
	"testing"
	"time"

	"github.com/google/uuid"
)

func TestWorker_StudioRelease(t *testing.T) {
	opens := time.Date(2027, 2, 7, 7, 0, 0, 0, time.UTC)
	ben, dinner := uuid.New(), uuid.New()
	chapter := func(experience uuid.UUID, at time.Time) StudioCandidate {
		return StudioCandidate{ExperienceID: experience, ReleaseID: uuid.New(), RecipientID: ben, OpensAt: at, Prefs: Preferences{ImportantDates: true}}
	}
	with := func(c ...StudioCandidate) *fakeRepo {
		repo := newFakeRepo()
		repo.subs = []Subscription{{Endpoint: "https://push.example.com/a"}}
		repo.studio = c
		return repo
	}
	run := func(t *testing.T, repo *fakeRepo, now time.Time) (*Worker, *fakeSender) {
		t.Helper()
		sender := &fakeSender{}
		w := NewWorker(repo, sender, func() time.Time { return now }, quietLog())
		if _, err := w.Tick(t.Context()); err != nil {
			t.Fatal(err)
		}
		return w, sender
	}

	t.Run("one notice for everything that opened, once, saying nothing", func(t *testing.T) {
		repo := with(chapter(dinner, opens), chapter(dinner, opens))
		_, sender := run(t, repo, opens)
		if len(sender.sent) != 1 {
			t.Fatalf("sent %d", len(sender.sent))
		}
		m := sender.sent[0]
		if m.Body != "Something is waiting for you in Amorae." || m.Path != "/together/studio/received/"+dinner.String() {
			t.Errorf("message = %+v", m)
		}
		if _, sender := run(t, repo, opens.Add(5*time.Minute)); len(sender.sent) != 0 {
			t.Error("told twice")
		}
	})
	t.Run("two experiences go to the list", func(t *testing.T) {
		_, sender := run(t, with(chapter(dinner, opens), chapter(uuid.New(), opens)), opens)
		if len(sender.sent) != 1 || !strings.HasSuffix(sender.sent[0].Path, "/received") {
			t.Errorf("sent %+v", sender.sent)
		}
	})
	t.Run("nothing early, stale, switched off or beyond the day's two", func(t *testing.T) {
		off, enough := chapter(dinner, opens), chapter(dinner, opens)
		off.Prefs = Preferences{}
		enough.ToldToday = studioDaily
		for name, c := range map[string]StudioCandidate{"off": off, "enough": enough, "stale": chapter(dinner, opens.Add(-studioGrace))} {
			if _, sender := run(t, with(c), opens); len(sender.sent) != 0 {
				t.Errorf("%s was sent", name)
			}
		}
		w, sender := run(t, with(chapter(dinner, opens)), opens.Add(-time.Hour))
		if len(sender.sent) != 0 || !w.NextDue().Equal(opens) {
			t.Errorf("early: sent %d, next due %v", len(sender.sent), w.NextDue())
		}
	})
	t.Run("waits out quiet hours", func(t *testing.T) {
		repo := with(chapter(dinner, opens))
		repo.budget = Budget{Prefs: Preferences{QuietFrom: "22:00", QuietTo: "08:00"}, Timezone: "UTC"}
		if _, sender := run(t, repo, opens); len(sender.sent) != 0 {
			t.Error("sent at seven in the morning")
		}
		if _, sender := run(t, repo, opens.Add(time.Hour)); len(sender.sent) != 1 {
			t.Error("not sent when they woke")
		}
	})
}
