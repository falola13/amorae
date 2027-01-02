package studio

import (
	"testing"
	"time"
)

func instant(t *testing.T, s string) time.Time {
	t.Helper()
	at, err := time.Parse(time.RFC3339, s)
	if err != nil {
		t.Fatal(err)
	}
	return at
}

func TestPlanTheDinner(t *testing.T) {
	p, found := plan(parsed(t, "valentine"))
	if len(found) > 0 {
		t.Fatalf("issues: %+v", found)
	}
	for i, want := range []string{"2027-02-07T07:00:00Z", "2027-02-14T18:00:00Z"} {
		if got := p.Releases[i].OpensAt; !got.Equal(instant(t, want)) {
			t.Errorf("chapter %d opens %s, want %s", i+1, got.UTC(), want)
		}
	}
	if !p.DiscoveryAt.Equal(p.Releases[0].OpensAt) {
		t.Errorf("discovery = %s, want the first chapter", p.DiscoveryAt)
	}
	if !p.FinalAt.Equal(instant(t, "2027-02-14T18:00:00Z")) {
		t.Errorf("final = %s", p.FinalAt)
	}
}

func TestPlanThirtySparseDays(t *testing.T) {
	p, found := plan(parsed(t, "birthday"))
	if len(found) > 0 {
		t.Fatalf("issues: %+v", found)
	}
	if len(p.Releases) != 7 {
		t.Errorf("%d chapters, want 7 and nothing for the empty days", len(p.Releases))
	}
	if !p.StartsAt.Equal(instant(t, "2027-05-15T23:00:00Z")) || !p.DiscoveryAt.Equal(p.StartsAt) {
		t.Errorf("starts %s, discovered %s", p.StartsAt, p.DiscoveryAt)
	}
	if !p.FinalAt.Equal(instant(t, "2027-06-14T23:00:00Z")) {
		t.Errorf("final = %s", p.FinalAt)
	}
}

func TestResolveWall(t *testing.T) {
	min := func(m int) *int { return &m }
	cases := map[string]struct {
		date, clock, zone string
		offset            *int
		want              string
		problem           wallProblem
	}{
		"ordinary":                {"2027-07-01", "08:00", "America/New_York", nil, "2027-07-01T12:00:00Z", wallFine},
		"skipped in spring":       {"2027-03-14", "02:30", "America/New_York", nil, "", wallMissing},
		"twice in autumn":         {"2027-11-07", "01:30", "America/New_York", nil, "", wallTwice},
		"the first of the two":    {"2027-11-07", "01:30", "America/New_York", min(-240), "2027-11-07T05:30:00Z", wallFine},
		"the second of the two":   {"2027-11-07", "01:30", "America/New_York", min(-300), "2027-11-07T06:30:00Z", wallFine},
		"an offset that is not":   {"2027-11-07", "01:30", "America/New_York", min(60), "", wallTwice},
		"a leap day":              {"2028-02-29", "00:00", "Africa/Lagos", nil, "2028-02-28T23:00:00Z", wallFine},
		"half an hour off":        {"2027-01-01", "00:00", "Asia/Kolkata", nil, "2026-12-31T18:30:00Z", wallFine},
		"a day that never was":    {"2011-12-30", "12:00", "Pacific/Apia", nil, "", wallMissing},
		"an hour after the gap":   {"2027-03-14", "03:00", "America/New_York", nil, "2027-03-14T07:00:00Z", wallFine},
		"half an hour moved back": {"2027-04-04", "01:45", "Australia/Lord_Howe", nil, "", wallTwice},
	}
	for name, c := range cases {
		t.Run(name, func(t *testing.T) {
			zone, err := loadZone(c.zone)
			if err != nil {
				t.Skipf("no zone data for %s", c.zone)
			}
			at, _, problem := resolveWall(c.date, c.clock, zone, c.offset)
			if problem != c.problem {
				t.Fatalf("problem = %v, want %v (%s)", problem, c.problem, at)
			}
			if c.want != "" && !at.Equal(instant(t, c.want)) {
				t.Errorf("got %s, want %s", at.UTC(), c.want)
			}
		})
	}
}

func TestPlanKeepsChaptersInsideTheWindow(t *testing.T) {
	d := parsed(t, "valentine")
	d.Releases[0].LocalDate = "2027-02-06"
	if _, found := plan(d); len(found) != 1 || found[0].Code != "before_window" {
		t.Errorf("a day early: %+v", found)
	}
	d = parsed(t, "valentine")
	d.Releases[1].LocalTime = "19:01"
	if _, found := plan(d); len(found) != 1 || found[0].Code != "after_final" {
		t.Errorf("a minute late: %+v", found)
	}
}

func TestRebaseMovesDaysNotHours(t *testing.T) {
	d := rebase(parsed(t, "valentine"), "2027-02-15", "Africa/Lagos", "20:00")
	got := [][2]string{}
	for _, r := range d.Releases {
		got = append(got, [2]string{r.LocalDate, r.LocalTime})
	}
	// The note keeps eight in the morning; the finale follows dinner.
	if got[0] != [2]string{"2027-02-08", "08:00"} || got[1] != [2]string{"2027-02-15", "20:00"} {
		t.Errorf("rebased to %v", got)
	}
	if parsed(t, "valentine").Releases[0].LocalDate != "2027-02-07" || d.Releases[0].ID != parsed(t, "valentine").Releases[0].ID {
		t.Error("rebasing changed the original, or an ID")
	}
	// Across a change of the clocks, eight in the morning is still eight.
	d.Timezone, d.EventDate = "Europe/London", "2027-02-15"
	moved := rebase(d, "2027-03-30", "Europe/London", "20:00")
	p, found := plan(moved)
	if len(found) > 0 || !p.Releases[0].OpensAt.Equal(instant(t, "2027-03-23T08:00:00Z")) ||
		!p.Releases[1].OpensAt.Equal(instant(t, "2027-03-30T19:00:00Z")) {
		t.Errorf("issues %+v, plan %+v", found, p.Releases)
	}
}
