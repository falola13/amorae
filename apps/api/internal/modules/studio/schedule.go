package studio

import (
	"fmt"
	"slices"
	"strings"
	"time"

	"github.com/google/uuid"
)

// targetTime stands for the final moment in a starter's slots.
const targetTime = "target"

// wallProblem is why a clock time could not become one instant.
type wallProblem int

const (
	wallFine wallProblem = iota
	// The clocks went forward over it: nobody's watch ever shows it.
	wallMissing
	// The clocks went back over it: it happens twice.
	wallTwice
)

func parseClock(s string) (hour, minute int, ok bool) {
	t, err := time.Parse("15:04", s)
	if err != nil || len(s) != 5 {
		return 0, 0, false
	}
	return t.Hour(), t.Minute(), true
}

func loadZone(name string) (*time.Location, error) {
	name = strings.TrimSpace(name)
	if name == "" || name == "Local" {
		return nil, fmt.Errorf("no timezone")
	}
	return time.LoadLocation(name)
}

// resolveWall finds the instant a clock in zone reads date and clock. offset
// picks one of two when the clocks go back, and is refused if it is neither.
func resolveWall(date, clock string, zone *time.Location, offset *int) (time.Time, int, wallProblem) {
	day, _ := parseDate(date)
	hour, minute, _ := parseClock(clock)
	naive := time.Date(day.Year(), day.Month(), day.Day(), hour, minute, 0, 0, time.UTC)

	var found []time.Time
	// Every offset the zone uses around then. A zone never moves by more than
	// a day, so a day either side sees both sides of any change.
	for h := -26; h <= 26; h++ {
		_, seconds := naive.Add(time.Duration(h) * time.Hour).In(zone).Zone()
		at := naive.Add(-time.Duration(seconds) * time.Second)
		if _, actual := at.In(zone).Zone(); actual == seconds && !slices.ContainsFunc(found, at.Equal) {
			found = append(found, at)
		}
	}
	slices.SortFunc(found, time.Time.Compare)
	switch {
	case len(found) == 0:
		return time.Time{}, 0, wallMissing
	case len(found) == 1:
		return found[0], offsetMinutes(found[0], zone), wallFine
	}
	if offset != nil {
		for _, at := range found {
			if offsetMinutes(at, zone) == *offset {
				return at, *offset, wallFine
			}
		}
	}
	return time.Time{}, 0, wallTwice
}

func offsetMinutes(at time.Time, zone *time.Location) int {
	_, seconds := at.In(zone).Zone()
	return seconds / 60
}

// PlannedRelease is one release with its instant worked out.
type PlannedRelease struct {
	ReleaseID     uuid.UUID `json:"release_id"`
	OpensAt       time.Time `json:"opens_at"`
	LocalDate     string    `json:"local_date"`
	LocalTime     string    `json:"local_time"`
	OffsetMinutes int       `json:"utc_offset_minutes"`
	Blocks        int       `json:"blocks"`
}

// Plan is a document's calendar turned into instants.
type Plan struct {
	StartsAt    time.Time
	DiscoveryAt time.Time
	FinalAt     time.Time
	// In the order they open.
	Releases []PlannedRelease
}

func wallIssue(p wallProblem) (code, message string) {
	if p == wallMissing {
		return "time_does_not_exist", "The clocks skip this time that day. Choose another."
	}
	return "time_happens_twice", "The clocks go back, so this time comes twice that day. Choose which one."
}

// plan resolves every time in the document and checks each falls between the
// first day of the countdown and the final moment.
func plan(d Document) (Plan, []Issue) {
	var found issues
	zone, err := loadZone(d.Timezone)
	if err != nil {
		found.add("invalid_timezone", "timezone", "Choose a timezone from the list.")
		return Plan{}, found
	}
	day, _ := parseDate(d.EventDate)
	first := day.AddDate(0, 0, -d.CountdownDays)
	// Calendar arithmetic, then midnight in the zone; never a count of hours.
	out := Plan{StartsAt: time.Date(first.Year(), first.Month(), first.Day(), 0, 0, 0, 0, zone).UTC()}

	final, _, problem := resolveWall(d.EventDate, d.FinalLocalTime, zone, d.FinalUTCOffsetMinutes)
	if problem != wallFine {
		code, message := wallIssue(problem)
		found.add(code, "final_local_time", message)
		return out, found
	}
	out.FinalAt = final

	for _, r := range d.Releases {
		at, offset, problem := resolveWall(r.LocalDate, r.LocalTime, zone, r.UTCOffsetMinutes)
		if problem != wallFine {
			code, message := wallIssue(problem)
			found.release(r.ID, code, "local_time", message)
			continue
		}
		if at.Before(out.StartsAt) {
			found.release(r.ID, "before_window", "local_date", fmt.Sprintf(
				"This is before the countdown begins on %s. Start the countdown earlier, or move it.", first.Format("2 January")))
		}
		if at.After(out.FinalAt) {
			found.release(r.ID, "after_final", "local_date", "This is after the final moment. Move it earlier, or make the finale later.")
		}
		out.Releases = append(out.Releases, PlannedRelease{
			ReleaseID: r.ID, OpensAt: at, LocalDate: r.LocalDate, LocalTime: r.LocalTime,
			OffsetMinutes: offset, Blocks: len(r.BlockIDs),
		})
	}
	slices.SortStableFunc(out.Releases, func(a, b PlannedRelease) int { return a.OpensAt.Compare(b.OpensAt) })
	out.settleDiscovery(d)
	return out, found
}

// settleDiscovery is when they can first know: the first chapter, or the
// start of the countdown if the creator chose to show one.
func (p *Plan) settleDiscovery(d Document) {
	if len(p.Releases) == 0 {
		return
	}
	p.DiscoveryAt = p.Releases[0].OpensAt
	if d.Discovery.Mode == discoverCountdown && p.StartsAt.Before(p.DiscoveryAt) {
		p.DiscoveryAt = p.StartsAt
	}
}

// rebase moves a document to a new day. Every chapter keeps its distance from
// the finale in calendar days and its time on the clock; one that opened with
// the finale follows it to the new time.
func rebase(d Document, date, timezone, finalTime string) Document {
	from, _ := parseDate(d.EventDate)
	to, _ := parseDate(date)
	days := int(to.Sub(from).Hours() / 24) // both are midnight UTC
	out := d
	out.EventDate, out.Timezone, out.FinalLocalTime, out.FinalUTCOffsetMinutes = date, timezone, finalTime, nil
	out.Releases = slices.Clone(d.Releases)
	for i := range out.Releases {
		r := &out.Releases[i]
		if r.LocalDate == d.EventDate && r.LocalTime == d.FinalLocalTime {
			r.LocalTime = finalTime
		}
		on, _ := parseDate(r.LocalDate)
		r.LocalDate = on.AddDate(0, 0, days).Format(time.DateOnly)
		r.UTCOffsetMinutes = nil
	}
	return out
}
