package notifications

import (
	"testing"
	"time"

	"github.com/google/uuid"
)

func TestForBirthday(t *testing.T) {
	day := func(s string) time.Time {
		d, err := time.Parse(time.DateOnly, s)
		if err != nil {
			t.Fatal(err)
		}
		return d
	}
	moment := func(s string) time.Time {
		m, err := time.Parse(time.RFC3339, s)
		if err != nil {
			t.Fatal(err)
		}
		return m
	}
	on := Preferences{ImportantDates: true}
	c := BirthdayCandidate{
		UserID: uuid.New(), Name: "Ben Example", PartnerID: uuid.New(), PartnerName: "Ada Example",
		Timezone: "Africa/Lagos", Date: day("2000-03-10"), Prefs: on, PartnerPrefs: on,
	}

	t.Run("the day, from eight in their own zone", func(t *testing.T) {
		if got := ForBirthday(c, moment("2027-03-10T06:59:00Z")); len(got) != 0 {
			t.Errorf("sent at 07:59: %+v", got)
		}
		got := ForBirthday(c, moment("2027-03-10T07:00:00Z"))
		if len(got) != 1 || got[0].UserID != c.UserID || got[0].Kind != KindBirthdayToday {
			t.Fatalf("got %+v", got)
		}
		m := got[0].Message
		if m.Title != "Happy birthday" || m.Body != "Your day is waiting in Amorae." || m.Path != "/together/birthday" {
			t.Errorf("message = %+v", m)
		}
		// The same key all day, so it goes once.
		later := ForBirthday(c, moment("2027-03-10T20:00:00Z"))
		if len(later) != 1 || later[0].Key != got[0].Key {
			t.Errorf("later = %+v", later)
		}
	})

	t.Run("a letter is mentioned", func(t *testing.T) {
		written := c
		written.LetterDates = []time.Time{day("2027-03-10")}
		got := ForBirthday(written, moment("2027-03-10T09:00:00Z"))
		if len(got) != 1 || got[0].Message.Body != "Ada left you a letter." {
			t.Errorf("got %+v", got)
		}
	})

	t.Run("three days before, the partner is asked", func(t *testing.T) {
		got := ForBirthday(c, moment("2027-03-07T07:00:00Z"))
		if len(got) != 1 || got[0].UserID != c.PartnerID || got[0].Kind != KindBirthdayLetterReminder {
			t.Fatalf("got %+v", got)
		}
		m := got[0].Message
		if m.Title != "Ben’s birthday is in 3 days" || m.Body != "Write a letter that opens on the day." ||
			m.Path != "/together/birthday/letter" {
			t.Errorf("message = %+v", m)
		}
	})

	t.Run("not once it is written, alone, switched off, or on another day", func(t *testing.T) {
		written, alone, off := c, c, c
		written.LetterDates = []time.Time{day("2027-03-10")}
		alone.PartnerID = uuid.Nil
		off.PartnerPrefs, off.Prefs = Preferences{}, Preferences{}
		for name, got := range map[string][]Notification{
			"written":    ForBirthday(written, moment("2027-03-07T09:00:00Z")),
			"alone":      ForBirthday(alone, moment("2027-03-07T09:00:00Z")),
			"off before": ForBirthday(off, moment("2027-03-07T09:00:00Z")),
			"off on":     ForBirthday(off, moment("2027-03-10T09:00:00Z")),
			"two before": ForBirthday(c, moment("2027-03-08T09:00:00Z")),
		} {
			if len(got) != 0 {
				t.Errorf("%s: got %+v", name, got)
			}
		}
	})

	t.Run("Feb 29 falls on the 28th in a short year", func(t *testing.T) {
		leap := c
		leap.Date = day("2000-02-29")
		if got := ForBirthday(leap, moment("2027-02-28T09:00:00Z")); len(got) != 1 {
			t.Errorf("on the 28th: %+v", got)
		}
		if got := ForBirthday(leap, moment("2028-02-28T09:00:00Z")); len(got) != 0 {
			t.Errorf("a leap year's 28th: %+v", got)
		}
	})

	t.Run("their partner's own ping opens the birthday page on the day", func(t *testing.T) {
		kept := ImportantDateCandidate{Birthday: true}
		if got := importantDatePath(kept, 0); got != "/together/birthday" {
			t.Errorf("on the day = %q", got)
		}
		if got := importantDatePath(kept, 7); got != "/together/milestones" {
			t.Errorf("a week out = %q", got)
		}
	})
}
