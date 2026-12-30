package yearbook

import (
	"strings"
	"testing"
	"time"

	"github.com/google/uuid"

	"github.com/falola13/amorae/apps/api/internal/platform/groq"
)

func on(year int, month time.Month, d int) time.Time {
	return time.Date(year, month, d, 0, 0, 0, 0, time.UTC)
}

func TestLatest_AYearOpensInItsLastWeek(t *testing.T) {
	for _, c := range []struct {
		today time.Time
		want  int
	}{
		{on(2026, time.December, 25), 2025},
		{on(2026, time.December, 26), 2026},
		{on(2026, time.December, 31), 2026},
		{on(2027, time.January, 1), 2026},
		{on(2027, time.June, 9), 2026},
	} {
		if got := Latest(c.today); got != c.want {
			t.Errorf("Latest(%s) = %d, want %d", c.today.Format(time.DateOnly), got, c.want)
		}
	}
}

func TestKept_Fresh(t *testing.T) {
	end := on(2026, time.December, 31)
	for _, c := range []struct {
		name     string
		kept     Kept
		today    time.Time
		hasModel bool
		want     bool
	}{
		{"made today stands for the day", Kept{Source: SourceRules, MadeOn: on(2026, time.December, 28)}, on(2026, time.December, 28), true, true},
		{"made yesterday, year still going", Kept{Source: SourceModel, MadeOn: on(2026, time.December, 28)}, on(2026, time.December, 29), true, false},
		{"made before the year ended, read after", Kept{Source: SourceModel, MadeOn: on(2026, time.December, 31)}, on(2027, time.January, 2), true, false},
		{"made after the year ended, by the model", Kept{Source: SourceModel, MadeOn: on(2027, time.January, 2)}, on(2027, time.March, 1), true, true},
		{"made after by the rules, a model to ask", Kept{Source: SourceRules, MadeOn: on(2027, time.January, 2)}, on(2027, time.January, 3), true, false},
		{"made after by the rules, no model", Kept{Source: SourceRules, MadeOn: on(2027, time.January, 2)}, on(2027, time.January, 3), false, true},
	} {
		if got := c.kept.Fresh(c.today, end, c.hasModel); got != c.want {
			t.Errorf("%s: Fresh = %v, want %v", c.name, got, c.want)
		}
	}
}

// Twelve notes, one a month, alternating writers.
func yearOfNotes(ada, ben uuid.UUID) []Note {
	out := []Note{}
	for m := 1; m <= 12; m++ {
		from := ada
		if m%2 == 0 {
			from = ben
		}
		out = append(out, Note{ID: uuid.New(), FromID: from, Date: on(2026, time.Month(m), 10),
			Text: "Thank you for the way you made month " + time.Month(m).String() + " easier."})
	}
	return out
}

func TestChoose_TheRulesSpreadAcrossTheYear(t *testing.T) {
	ada, ben := uuid.New(), uuid.New()
	c := Candidates{Notes: yearOfNotes(ada, ben)}

	first := Choose(c, Picks{})
	if len(first.Notes) != ShownNotes {
		t.Fatalf("picked %d notes, want %d", len(first.Notes), ShownNotes)
	}
	again := Choose(c, Picks{})
	for i := range first.Notes {
		if first.Notes[i] != again.Notes[i] {
			t.Fatalf("the same year gave different picks: %v then %v", first.Notes, again.Notes)
		}
	}
	// One from each quarter, in the order they were written.
	picked := Picked(c, first).Notes
	for i, n := range picked {
		if q := (int(n.Date.Month()) - 1) / 3; q != i {
			t.Errorf("pick %d is from %s, want quarter %d", i, n.Date.Month(), i+1)
		}
	}
}

func TestChoose_KeepsWhatWasWantedAndIgnoresWhatIsNotThere(t *testing.T) {
	ada, ben := uuid.New(), uuid.New()
	c := Candidates{Notes: yearOfNotes(ada, ben)}
	wanted := []uuid.UUID{c.Notes[11].ID, uuid.New(), c.Notes[11].ID, c.Notes[10].ID}

	got := Choose(c, Picks{Notes: wanted})
	if len(got.Notes) != ShownNotes {
		t.Fatalf("picked %d notes, want %d", len(got.Notes), ShownNotes)
	}
	has := func(id uuid.UUID) bool {
		for _, g := range got.Notes {
			if g == id {
				return true
			}
		}
		return false
	}
	if !has(c.Notes[11].ID) || !has(c.Notes[10].ID) {
		t.Errorf("the wanted notes were not kept: %v", got.Notes)
	}
	if has(wanted[1]) {
		t.Errorf("a note that does not exist was picked")
	}
	seen := map[uuid.UUID]bool{}
	for _, g := range got.Notes {
		if seen[g] {
			t.Errorf("%v was picked twice", g)
		}
		seen[g] = true
	}
}

func TestChoose_BothAreHeardWhenBothWrote(t *testing.T) {
	ada, ben := uuid.New(), uuid.New()
	c := Candidates{}
	for m := 1; m <= 8; m++ {
		c.Notes = append(c.Notes, Note{ID: uuid.New(), FromID: ada, Date: on(2026, time.Month(m), 3),
			Text: "A long and specific thank you, number " + time.Month(m).String() + ", from Ada to Ben."})
	}
	bens := Note{ID: uuid.New(), FromID: ben, Date: on(2026, time.February, 4), Text: "Thanks for today."}
	c.Notes = append(c.Notes, bens)

	got := Choose(c, Picks{})
	found := false
	for _, id := range got.Notes {
		found = found || id == bens.ID
	}
	if !found {
		t.Errorf("only one of them was picked, though both wrote")
	}
}

func TestPicked_ALineSinceDeletedIsPassedOver(t *testing.T) {
	ada, ben := uuid.New(), uuid.New()
	c := Candidates{Notes: yearOfNotes(ada, ben)[:2]}
	got := Picked(c, Picks{Notes: []uuid.UUID{uuid.New(), c.Notes[1].ID}, Questions: []string{"2026-05-05"}})
	if len(got.Notes) != 1 || got.Notes[0].ID != c.Notes[1].ID || len(got.Questions) != 0 {
		t.Errorf("Picked = %+v", got)
	}
}

func TestAcross(t *testing.T) {
	ten := []int{0, 1, 2, 3, 4, 5, 6, 7, 8, 9}
	got := Across(ten, 4)
	if len(got) != 4 || got[0] != 0 || got[3] != 9 {
		t.Errorf("Across(ten, 4) = %v, want four from first to last", got)
	}
	if got := Across(ten[:3], 4); len(got) != 3 {
		t.Errorf("fewer than asked should all be kept, got %v", got)
	}
}

func TestBrief_SaysNothingOfWhoOrWhen(t *testing.T) {
	ada, ben := uuid.New(), uuid.New()
	c := Candidates{
		Questions: []Question{{AskedOn: on(2026, time.May, 5), Question: "What made you laugh this week?",
			Answers: [2]Answer{{AuthorID: ada, Text: "The goat on the road."}, {AuthorID: ben, Text: "You, chasing the goat."}}}},
		Notes:   yearOfNotes(ada, ben)[:3],
		Journal: []Entry{{ID: uuid.New(), AuthorID: ben, Date: on(2026, time.July, 7), Tag: "Gratitude", Text: "A slow morning with nowhere to be."}},
	}
	b := writeBrief(c)
	for _, leak := range []string{ada.String(), ben.String(), c.Notes[0].ID.String(), c.Journal[0].ID.String(), "2026"} {
		if strings.Contains(b.text, leak) {
			t.Errorf("the brief gives away %q:\n%s", leak, b.text)
		}
	}
	for _, want := range []string{"q1. What made you laugh this week?", "A: The goat on the road.", "B: You, chasing the goat.", "n1 (", "j1 (B)"} {
		if !strings.Contains(b.text, want) {
			t.Errorf("the brief is missing %q:\n%s", want, b.text)
		}
	}
}

func TestBrief_OnlyKeysThatWereGivenCount(t *testing.T) {
	ada, ben := uuid.New(), uuid.New()
	c := Candidates{Notes: yearOfNotes(ada, ben)[:3]}
	b := writeBrief(c)

	got, err := b.read(`{"questions":["q9"],"notes":["n2","n77","` + uuid.NewString() + `"],"journal":null,"summary":"They had a lovely year."}`)
	if err != nil {
		t.Fatal(err)
	}
	if len(got.Notes) != 1 || got.Notes[0] != b.notes["n2"] || len(got.Questions) != 0 || len(got.Journal) != 0 {
		t.Errorf("read = %+v", got)
	}
	if _, err := b.read(`not json`); err == nil {
		t.Errorf("a reply that is not JSON should be an error")
	}
}

func TestClip_CutsALongLineAndFlattensIt(t *testing.T) {
	got := clip("one\ntwo   three " + strings.Repeat("x", 400))
	if strings.Contains(got, "\n") || !strings.HasPrefix(got, "one two three ") {
		t.Errorf("clip did not flatten: %q", got)
	}
	if n := len([]rune(got)); n != askedClip+1 {
		t.Errorf("clip left %d characters, want %d and the mark", n, askedClip)
	}
}

var _ Model = (*groq.Client)(nil)
