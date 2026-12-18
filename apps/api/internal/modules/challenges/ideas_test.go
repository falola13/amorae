package challenges

import (
	"context"
	"errors"
	"math/rand/v2"
	"strings"
	"testing"
	"time"

	"github.com/falola13/amorae/apps/api/internal/platform/apperr"
	"github.com/falola13/amorae/apps/api/internal/platform/groq"
)

func goodIdea() Idea {
	return Idea{
		Title: "Eight glasses a day", Why: "A small habit to cheer each other on with.",
		Category: IdeaHealth, Kind: KindTogether, Days: 7,
		Measure: MeasureCount, Unit: "glasses", DailyTarget: ptr(8.0),
		Prompts: []string{"Drink eight glasses today."},
	}
}

func fieldsOf(t *testing.T, err error) map[string]string {
	t.Helper()
	ae, ok := apperr.As(err)
	if !ok {
		t.Fatalf("err = %v, want a validation error", err)
	}
	return ae.Fields
}

func TestValidateIdea(t *testing.T) {
	if _, err := ValidateIdea(goodIdea()); err != nil {
		t.Fatalf("a good count idea was refused: %v", err)
	}

	log := goodIdea()
	log.Measure, log.Unit, log.DailyTarget = MeasureLog, "minutes", nil
	if _, err := ValidateIdea(log); err != nil {
		t.Errorf("a good log idea was refused: %v", err)
	}
	check := goodIdea()
	check.Measure, check.Unit, check.DailyTarget = MeasureCheck, "", nil
	if _, err := ValidateIdea(check); err != nil {
		t.Errorf("a good check idea was refused: %v", err)
	}

	cases := map[string]struct {
		change func(*Idea)
		field  string
	}{
		"count without a unit":       {func(i *Idea) { i.Unit = "" }, "unit"},
		"count without a target":     {func(i *Idea) { i.DailyTarget = nil }, "daily_target"},
		"count with a zero target":   {func(i *Idea) { i.DailyTarget = ptr(0.0) }, "daily_target"},
		"log with a target":          {func(i *Idea) { i.Measure = MeasureLog }, "daily_target"},
		"check with a unit":          {func(i *Idea) { i.Measure, i.DailyTarget = MeasureCheck, nil }, "unit"},
		"unknown measure":            {func(i *Idea) { i.Measure = "streak" }, "measure"},
		"unknown category":           {func(i *Idea) { i.Category = "weight loss" }, "category"},
		"too few days":               {func(i *Idea) { i.Days = 2 }, "days"},
		"too many days":              {func(i *Idea) { i.Days = 101 }, "days"},
		"title too long":             {func(i *Idea) { i.Title = strings.Repeat("a", 81) }, "title"},
		"why too long":               {func(i *Idea) { i.Why = strings.Repeat("a", 161) }, "why"},
		"no why":                     {func(i *Idea) { i.Why = " " }, "why"},
		"prompts neither 1 nor days": {func(i *Idea) { i.Prompts = []string{"a", "b"} }, "prompts"},
		"an empty prompt":            {func(i *Idea) { i.Prompts = []string{"  "} }, "prompts"},
		"a prompt too long":          {func(i *Idea) { i.Prompts = []string{strings.Repeat("a", 201)} }, "prompts"},
		"unknown kind":               {func(i *Idea) { i.Kind = "both" }, "kind"},
	}
	for name, tc := range cases {
		t.Run(name, func(t *testing.T) {
			idea := goodIdea()
			tc.change(&idea)
			_, err := ValidateIdea(idea)
			if _, ok := fieldsOf(t, err)[tc.field]; !ok {
				t.Errorf("fields = %v, want %q", fieldsOf(t, err), tc.field)
			}
		})
	}
}

func TestIdea_DayTextsRepeatsOneLine(t *testing.T) {
	got := goodIdea().DayTexts()
	if len(got) != 7 || got[6] != "Drink eight glasses today." {
		t.Errorf("day texts = %v", got)
	}
}

func TestIdea_Adjust(t *testing.T) {
	perDay := goodIdea()
	perDay.Days = 5
	perDay.Prompts = []string{"1", "2", "3", "4", "5"}

	t.Run("fewer days keeps the first lines", func(t *testing.T) {
		got, err := perDay.Adjust(AcceptInput{Days: ptr(3)})
		if err != nil || len(got.Prompts) != 3 || got.Prompts[2] != "3" {
			t.Fatalf("got %v, %v", got.Prompts, err)
		}
		if len(perDay.Prompts) != 5 {
			t.Error("adjusting changed the idea it was adjusting")
		}
	})
	t.Run("more days needs lines for them", func(t *testing.T) {
		_, err := perDay.Adjust(AcceptInput{Days: ptr(8)})
		if _, ok := fieldsOf(t, err)["prompts"]; !ok {
			t.Errorf("err = %v", err)
		}
	})
	t.Run("one line for every day stretches to any length", func(t *testing.T) {
		got, err := goodIdea().Adjust(AcceptInput{Days: ptr(30), DailyTarget: ptr(6.0), Kind: ptr("mine"), Title: ptr("  Six glasses ")})
		if err != nil {
			t.Fatal(err)
		}
		if got.Days != 30 || *got.DailyTarget != 6 || got.Kind != KindMine || got.Title != "Six glasses" {
			t.Errorf("got %+v", got)
		}
	})
	t.Run("a unit cannot be taken off a count", func(t *testing.T) {
		_, err := goodIdea().Adjust(AcceptInput{Unit: ptr("")})
		if _, ok := fieldsOf(t, err)["unit"]; !ok {
			t.Errorf("err = %v", err)
		}
	})
}

func TestValidateTweak(t *testing.T) {
	if got, err := ValidateTweak("  shorter please "); err != nil || got != "shorter please" {
		t.Errorf("got %q, %v", got, err)
	}
	for _, bad := range []string{"", "   ", strings.Repeat("a", 201)} {
		if _, err := ValidateTweak(bad); err == nil {
			t.Errorf("%q was accepted", bad)
		}
	}
}

// --- cadence ---------------------------------------------------------------

func inWindow(t *testing.T, at time.Time, zone *time.Location) {
	t.Helper()
	local := at.In(zone)
	minute := local.Hour()*60 + local.Minute()
	if minute < ideaWindowOpens || minute >= ideaWindowCloses {
		t.Fatalf("%s is outside 10:00–19:30 local", local.Format(time.RFC3339))
	}
}

func TestIdeaCadence_StaysInBoundsAndInTheWindow(t *testing.T) {
	lagos, _ := time.LoadLocation("Africa/Lagos")
	// The window can push a moment at most to the next day's close.
	const slack = 24 * time.Hour

	cases := []struct {
		name   string
		next   func(time.Time, *rand.Rand) time.Time
		lo, hi time.Duration
	}{
		{"first", func(n time.Time, r *rand.Rand) time.Time { return FirstIdeaAt(n, lagos, r) }, 24 * time.Hour, 72 * time.Hour},
		{"ordinary", func(n time.Time, r *rand.Rand) time.Time { return NextIdeaAt(n, lagos, false, r) }, 60 * time.Hour, 108 * time.Hour},
		{"while one runs", func(n time.Time, r *rand.Rand) time.Time { return NextIdeaAt(n, lagos, true, r) }, 120 * time.Hour, 168 * time.Hour},
		{"retry", func(n time.Time, r *rand.Rand) time.Time { return RetryIdeaAt(n, lagos, r) }, 3 * time.Hour, 6 * time.Hour},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			minutes := map[int]bool{}
			for seed := uint64(0); seed < 300; seed++ {
				r := rand.New(rand.NewPCG(seed, seed*7+1))
				now := time.Date(2026, 12, 18, 0, 0, 0, 0, time.UTC).Add(time.Duration(seed) * 37 * time.Minute)
				at := tc.next(now, r)
				if at.Before(now.Add(tc.lo)) || at.After(now.Add(tc.hi+slack)) {
					t.Fatalf("seed %d: %s is %s after now, want %s..%s(+window)", seed, at, at.Sub(now), tc.lo, tc.hi)
				}
				inWindow(t, at, lagos)
				minutes[at.In(lagos).Hour()*60+at.In(lagos).Minute()] = true
			}
			// Not the same moment every time: enough different minutes of the
			// day that nobody could learn to expect it.
			if len(minutes) < 100 {
				t.Errorf("only %d different minutes of the day in 300 draws", len(minutes))
			}
		})
	}
}

func TestIntoIdeaWindow(t *testing.T) {
	r := rand.New(rand.NewPCG(1, 2))
	inside := time.Date(2026, 12, 18, 13, 5, 0, 0, time.UTC)
	if got := IntoIdeaWindow(inside, time.UTC, r); !got.Equal(inside) {
		t.Errorf("a moment already inside moved: %s", got)
	}
	early := time.Date(2026, 12, 18, 6, 0, 0, 0, time.UTC)
	if got := IntoIdeaWindow(early, time.UTC, r); got.Day() != 18 || got.Hour() < 10 {
		t.Errorf("a morning moment went to %s, want later that day", got)
	}
	late := time.Date(2026, 12, 18, 21, 0, 0, 0, time.UTC)
	if got := IntoIdeaWindow(late, time.UTC, r); got.Day() != 19 {
		t.Errorf("an evening moment went to %s, want the next day", got)
	}
}

func TestTargetCategory(t *testing.T) {
	seen := map[string]bool{}
	for seed := uint64(0); seed < 500; seed++ {
		r := rand.New(rand.NewPCG(seed, 3))
		got := TargetCategory([]string{IdeaHealth, IdeaFun, IdeaRest}, false, r)
		switch got {
		case IdeaHealth, IdeaFun:
			t.Fatalf("picked %q, one of the last two", got)
		case IdeaPrayer, IdeaFaith:
			t.Fatalf("picked %q with faith not welcome", got)
		case IdeaOther:
			t.Fatal("picked other")
		}
		seen[got] = true
	}
	// The third most recent is not excluded, and variety is the point.
	if !seen[IdeaRest] || len(seen) < 8 {
		t.Errorf("only saw %v", seen)
	}
	r := rand.New(rand.NewPCG(9, 9))
	faith := false
	for i := 0; i < 500 && !faith; i++ {
		c := TargetCategory(nil, true, r)
		faith = c == IdeaFaith || c == IdeaPrayer
	}
	if !faith {
		t.Error("faith was never aimed at when it is welcome")
	}
}

// --- the model -------------------------------------------------------------

// scriptedModel answers with each reply in turn and keeps what it was sent.
type scriptedModel struct {
	replies []string
	err     error
	calls   [][]groq.Message
}

func (m *scriptedModel) JSON(_ context.Context, messages []groq.Message, _ float64) (string, error) {
	m.calls = append(m.calls, append([]groq.Message(nil), messages...))
	if m.err != nil {
		return "", m.err
	}
	reply := m.replies[0]
	if len(m.replies) > 1 {
		m.replies = m.replies[1:]
	}
	return reply, nil
}

const goodReply = `{"title":"Ten pages a day","why":"A quiet half-hour that is yours.","category":"learning",
"kind":"mine","days":14,"measure":"count","unit":"pages","daily_target":10,"prompts":["Read ten pages."]}`

func TestWriteIdea_RetriesOnceWithTheReason(t *testing.T) {
	m := &scriptedModel{replies: []string{`{"title":"x","measure":"count"}`, goodReply}}
	idea, err := writeIdea(context.Background(), m, ideaMessages(Brief{Target: IdeaLearning}), nil)
	if err != nil {
		t.Fatal(err)
	}
	if idea.Title != "Ten pages a day" || *idea.DailyTarget != 10 {
		t.Errorf("idea = %+v", idea)
	}
	if len(m.calls) != 2 {
		t.Fatalf("calls = %d, want 2", len(m.calls))
	}
	second := m.calls[1]
	last := second[len(second)-1].Content
	if second[len(second)-2].Role != "assistant" || !strings.Contains(last, "unit:") || !strings.Contains(last, "daily_target:") {
		t.Errorf("the retry did not carry the reason: %q", last)
	}
}

func TestWriteIdea_GivesUpAfterTwoBadReplies(t *testing.T) {
	m := &scriptedModel{replies: []string{"not json"}}
	_, err := writeIdea(context.Background(), m, ideaMessages(Brief{}), nil)
	if !errors.Is(err, ErrIdeasUnavailable) && !strings.Contains(err.Error(), "ideas_unavailable") {
		t.Fatalf("err = %v", err)
	}
	if ae, ok := apperr.As(err); !ok || ae.Code != "ideas_unavailable" || ae.Err == nil {
		t.Errorf("err = %#v, want the friendly error with the cause kept", err)
	}
	if len(m.calls) != 2 {
		t.Errorf("calls = %d, want 2", len(m.calls))
	}
}

func TestWriteIdea_AModelErrorIsNotRetried(t *testing.T) {
	m := &scriptedModel{err: context.DeadlineExceeded}
	if _, err := writeIdea(context.Background(), m, ideaMessages(Brief{}), nil); err == nil {
		t.Fatal("no error")
	}
	if len(m.calls) != 1 {
		t.Errorf("calls = %d, want 1", len(m.calls))
	}
}

func TestWriteIdea_FaithWhereItIsNotWelcomeIsRefused(t *testing.T) {
	prayer := `{"title":"Pray nightly","why":"A short prayer before sleep.","category":"prayer","kind":"together",
"days":7,"measure":"check","unit":"","daily_target":null,"prompts":["Pray together."]}`
	m := &scriptedModel{replies: []string{prayer, goodReply}}
	b := Brief{FaithWelcome: false}
	idea, err := writeIdea(context.Background(), m, ideaMessages(b), fitsBrief(b))
	if err != nil || idea.Category != IdeaLearning {
		t.Fatalf("idea = %+v, err = %v", idea, err)
	}
}

// The brief carries titles and shapes only: it is the whole of what leaves.
func TestUserBrief_SaysOnlyWhatItShould(t *testing.T) {
	b := Brief{
		Today:   time.Date(2026, 12, 18, 0, 0, 0, 0, time.UTC),
		History: []PastChallenge{{Title: "Seven days of noticing", Category: IdeaConnection, Measure: MeasureCheck, Days: 7, Outcome: "finished"}},
		LetGo:   []string{"Cold showers"},
		Goals:   []string{"Save for a holiday"},
		Target:  IdeaRest, FaithWelcome: true,
	}
	got := userBrief(b)
	for _, want := range []string{"Friday 18 December 2026", "Target category: rest.", "Faith content is welcome.",
		"Seven days of noticing (connection, check, 7 days): finished", "Cold showers", "Save for a holiday"} {
		if !strings.Contains(got, want) {
			t.Errorf("brief is missing %q:\n%s", want, got)
		}
	}
}

func TestCanned_PrefersTheTargetAndEchoesATweak(t *testing.T) {
	c := NewCanned()
	reply, err := c.JSON(context.Background(), ideaMessages(Brief{Target: IdeaLearning}), 0)
	if err != nil {
		t.Fatal(err)
	}
	idea, err := parseIdea(reply)
	if err != nil || idea.Category != IdeaLearning {
		t.Fatalf("idea = %+v, err = %v", idea, err)
	}
	echoed, _ := c.JSON(context.Background(), tweakMessages(Brief{}, idea, "shorter"), 0)
	if again, err := parseIdea(echoed); err != nil || again.Title != idea.Title {
		t.Errorf("tweak = %+v, err = %v", again, err)
	}
	for _, i := range cannedIdeas {
		if _, err := ValidateIdea(i); err != nil {
			t.Errorf("canned %q is not a valid idea: %v", i.Title, err)
		}
	}
}

// --- marking a number --------------------------------------------------------

func TestReadEntry_Numbers(t *testing.T) {
	count := Challenge{Measure: MeasureCount, Unit: "glasses", DailyTarget: ptr(8.0)}
	log := Challenge{Measure: MeasureLog, Unit: "kg"}
	check := Challenge{Measure: MeasureCheck}

	if e, err := ReadEntry(count, nil, nil, nil, ptr(8.0)); err != nil || !e.SetMark || e.Mark != MarkDone || !e.SetValue || *e.Value != 8 {
		t.Errorf("reaching the target: %+v, %v", e, err)
	}
	if e, err := ReadEntry(count, nil, nil, nil, ptr(5.0)); err != nil || e.SetMark || !e.ClearMark || !e.SetValue || *e.Value != 5 {
		t.Errorf("short of the target: %+v, %v", e, err)
	}
	if e, err := ReadEntry(log, nil, nil, nil, ptr(0.0)); err != nil || e.Mark != MarkDone || *e.Value != 0 {
		t.Errorf("a logged zero: %+v, %v", e, err)
	}
	if _, err := ReadEntry(check, nil, nil, nil, ptr(1.0)); err == nil {
		t.Error("a number on a check day was accepted")
	}
	for _, bad := range []float64{-1, MaxValue + 1} {
		if _, err := ReadEntry(log, nil, nil, nil, &bad); err == nil {
			t.Errorf("%v was accepted", bad)
		}
	}
	// Taking the day back on a count day takes its number with it.
	if e, err := ReadEntry(count, ptr(false), nil, nil, nil); err != nil || !e.ClearMark || !e.SetValue || e.Value != nil {
		t.Errorf("taking it back: %+v, %v", e, err)
	}
	// And on a check day nothing about numbers changes.
	if e, err := ReadEntry(check, ptr(true), nil, nil, nil); err != nil || e.SetValue {
		t.Errorf("a check: %+v, %v", e, err)
	}
	// A note rides along with a number.
	if e, err := ReadEntry(log, nil, nil, ptr(" heavy day "), ptr(71.5)); err != nil || *e.Note != "heavy day" {
		t.Errorf("note with a number: %+v, %v", e, err)
	}
}
