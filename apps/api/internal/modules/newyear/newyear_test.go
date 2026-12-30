package newyear

import (
	"testing"
	"time"

	"github.com/google/uuid"
)

func on(year int, month time.Month, d int) time.Time {
	return time.Date(year, month, d, 0, 0, 0, 0, time.UTC)
}

func TestCurrent(t *testing.T) {
	cases := []struct {
		name      string
		today     time.Time
		open      bool
		year      int
		daysUntil int
	}{
		{"the day before writing opens", on(2026, time.December, 25), false, 0, 0},
		{"the day writing opens", on(2026, time.December, 26), true, 2027, 6},
		{"New Year's Eve", on(2026, time.December, 31), true, 2027, 1},
		{"New Year's Day", on(2027, time.January, 1), true, 2027, 0},
		{"the last day for a late one", on(2027, time.January, 14), true, 2027, 0},
		{"the day after that", on(2027, time.January, 15), false, 0, 0},
		{"the middle of the year", on(2027, time.June, 9), false, 0, 0},
	}
	for _, c := range cases {
		t.Run(c.name, func(t *testing.T) {
			s, ok := Current(c.today)
			if ok != c.open {
				t.Fatalf("open = %v, want %v", ok, c.open)
			}
			if !ok {
				return
			}
			if s.Year != c.year || s.DaysUntil != c.daysUntil ||
				!s.OpensOn.Equal(on(c.year, time.January, 1)) || !s.Until.Equal(on(c.year, time.January, 14)) {
				t.Errorf("season = %+v", s)
			}
		})
	}
}

func TestAssemble_KeepsTheSeal(t *testing.T) {
	ada, ben := uuid.New(), uuid.New()
	season, _ := Current(on(2026, time.December, 30))
	letters := []Letter{
		{ID: uuid.New(), AuthorID: ada, OpensOn: on(2027, time.January, 1), Text: "Ada, for 2027"},
		{ID: uuid.New(), AuthorID: ben, OpensOn: on(2027, time.January, 1), Text: "Ben, for 2027"},
		{ID: uuid.New(), AuthorID: ben, OpensOn: on(2026, time.January, 1), Text: "Ben, for 2026"},
	}

	t.Run("before the day, theirs is only known to be waiting", func(t *testing.T) {
		v := assemble(ada, &season, on(2026, time.December, 30), letters)
		if v.Mine == nil || v.Mine.Text != "Ada, for 2027" {
			t.Errorf("mine = %+v", v.Mine)
		}
		if v.Theirs != nil || !v.TheirsSealed {
			t.Errorf("theirs = %+v, sealed = %v", v.Theirs, v.TheirsSealed)
		}
		if len(v.Past) != 1 || v.Past[0].Text != "Ben, for 2026" {
			t.Errorf("past = %+v", v.Past)
		}
	})

	t.Run("on the day, it is theirs to read", func(t *testing.T) {
		opened, _ := Current(on(2027, time.January, 1))
		v := assemble(ada, &opened, on(2027, time.January, 1), letters)
		if v.Theirs == nil || v.Theirs.Text != "Ben, for 2027" || v.TheirsSealed {
			t.Errorf("theirs = %+v, sealed = %v", v.Theirs, v.TheirsSealed)
		}
	})

	t.Run("after the season, both are kept among the past ones", func(t *testing.T) {
		v := assemble(ada, nil, on(2027, time.March, 1), letters)
		if v.Mine != nil || v.Theirs != nil || v.TheirsSealed || len(v.Past) != 3 {
			t.Errorf("view = %+v", v)
		}
	})

	t.Run("a sealed letter is never among the past ones", func(t *testing.T) {
		// Not a state the service reaches: nobody can write outside a season.
		v := assemble(ada, nil, on(2026, time.December, 20), letters)
		if len(v.Past) != 1 || v.Past[0].Text != "Ben, for 2026" {
			t.Errorf("past = %+v", v.Past)
		}
	})
}
