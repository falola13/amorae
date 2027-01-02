package prayers

import (
	"context"
	"errors"
	"strings"
	"testing"
	"time"

	"github.com/falola13/amorae/apps/api/internal/platform/ai"
	"github.com/falola13/amorae/apps/api/internal/platform/apperr"
)

func goodPoints(n int) []PointIdea {
	out := make([]PointIdea, n)
	for i := range out {
		out[i] = PointIdea{Title: "Peace before Thursday", Text: "Lord, steady us.", Scripture: "Philippians 4:6-7"}
	}
	return out
}

func TestValidatePointIdeas(t *testing.T) {
	long := func(n int) string { return strings.Repeat("a", n) }
	bad := map[string]func() []PointIdea{
		"too few":        func() []PointIdea { return goodPoints(2) },
		"too many":       func() []PointIdea { return goodPoints(6) },
		"no title":       func() []PointIdea { p := goodPoints(3); p[1].Title = "  "; return p },
		"title too long": func() []PointIdea { p := goodPoints(3); p[0].Title = long(81); return p },
		"text too long":  func() []PointIdea { p := goodPoints(3); p[2].Text = long(301); return p },
	}
	for name, make := range bad {
		if _, err := ValidatePointIdeas(make()); err == nil {
			t.Errorf("%s: accepted", name)
		}
	}

	// At the limits is fine, and text is optional.
	p := goodPoints(5)
	p[0].Title, p[0].Text = long(80), long(300)
	p[1].Text = ""
	if got, err := ValidatePointIdeas(p); err != nil || len(got) != 5 {
		t.Fatalf("at the limits: %v", err)
	}
}

func TestValidatePointIdeas_BlanksAScriptureThatIsNotAReference(t *testing.T) {
	cases := map[string]string{
		"Philippians 4:6-7":                 "Philippians 4:6-7",
		"1 Corinthians 13:4–7":              "1 Corinthians 13:4-7", // en dash
		"Song of Solomon 2:4":               "Song of Solomon 2:4",
		"Psalm 23:1":                        "Psalm 23:1",
		"  John 3:16 ":                      "John 3:16",
		"Psalm 23":                          "", // no verse
		"Proverbs":                          "",
		"The Lord is my shepherd:":          "",
		"For God so loved the world, 3:16.": "",
		"John 3:16 For God so loved":        "",
		strings.Repeat("Abc ", 20) + "1:1":  "",
	}
	for in, want := range cases {
		p := goodPoints(3)
		p[0].Scripture = in
		got, err := ValidatePointIdeas(p)
		if err != nil {
			t.Fatalf("%q: %v", in, err)
		}
		if got[0].Scripture != want {
			t.Errorf("scripture %q = %q, want %q", in, got[0].Scripture, want)
		}
	}
}

func TestValidateSuggestionAsk(t *testing.T) {
	if got, err := ValidateSuggestionAsk("  shorter "); err != nil || got != "shorter" {
		t.Errorf("got %q, %v", got, err)
	}
	if got, err := ValidateSuggestionAsk(""); err != nil || got != "" {
		t.Errorf("empty: %q, %v", got, err)
	}
	_, err := ValidateSuggestionAsk(strings.Repeat("é", 201))
	if ae, ok := apperr.As(err); !ok || ae.Fields["request"] == "" {
		t.Errorf("too long: %v", err)
	}
}

func TestSeason(t *testing.T) {
	d := func(y int, m time.Month, day int) time.Time { return time.Date(y, m, day, 15, 0, 0, 0, time.UTC) }
	cases := []struct {
		day  time.Time
		want string
	}{
		{d(2026, 12, 18), "Advent"}, // Christmas 2026 is a Friday; Advent began 29 Nov
		{d(2026, 11, 29), "Advent"},
		{d(2026, 11, 28), ""},
		{d(2026, 12, 25), "Christmastide"},
		{d(2027, 1, 5), "Christmastide"},
		{d(2027, 1, 6), ""},
		{d(2026, 2, 18), "Lent"}, // Ash Wednesday 2026; Easter is 5 April
		{d(2026, 3, 29), "Holy Week"},
		{d(2026, 4, 5), "Eastertide"},
		{d(2026, 5, 24), "Eastertide"}, // Pentecost
		{d(2026, 5, 25), ""},
		{d(2026, 8, 1), ""},
	}
	for _, c := range cases {
		if got := Season(c.day); got != c.want {
			t.Errorf("%s = %q, want %q", c.day.Format("2006-01-02"), got, c.want)
		}
	}
}

func TestSuggestionBrief(t *testing.T) {
	b := SuggestionBrief{
		Today:       time.Date(2026, 12, 18, 0, 0, 0, 0, time.UTC),
		Season:      "Advent",
		ThisWeek:    []string{"Peace for the move"},
		RecentWeeks: []string{"Rest"},
		Answered:    []string{"Ben's interview"},
		Requests:    []BriefRequest{{Text: "Pray for my mum", Mine: true}, {Text: "Pray for the deadline", Mine: false}},
		Events:      []BriefEvent{{Title: "Dinner with parents", InDays: 0}, {Title: "Flight", InDays: 1}, {Title: "Carols", InDays: 6}},
		Goals:       []string{"Save for the trip"},
		Challenges:  []string{"Advent together"},
		Ask:         "something about our finances",
	}
	got := suggestionBrief(b)
	for _, want := range []string{
		"Friday 18 December 2026", "Church season: Advent", "Peace for the move", "Rest",
		"Ben's interview", "asked by partner A: Pray for my mum", "asked by partner B: Pray for the deadline",
		"Dinner with parents (today)", "Flight (tomorrow)", "Carols (in 6 days)",
		"Save for the trip", "Advent together", "something about our finances",
	} {
		if !strings.Contains(got, want) {
			t.Errorf("brief is missing %q:\n%s", want, got)
		}
	}
	// Nothing is mentioned that was not given.
	bare := suggestionBrief(SuggestionBrief{Today: b.Today})
	for _, never := range []string{"season", "answered", "requests", "Coming up", "Goals", "Challenges", "asked for"} {
		if strings.Contains(bare, never) {
			t.Errorf("bare brief mentions %q:\n%s", never, bare)
		}
	}
}

// scripted answers each ask with the next reply and keeps what it was sent.
type scripted struct {
	replies []string
	err     error
	sent    [][]ai.Message
}

func (s *scripted) JSON(_ context.Context, m []ai.Message, _ float64) (string, error) {
	s.sent = append(s.sent, append([]ai.Message(nil), m...))
	if s.err != nil {
		return "", s.err
	}
	r := s.replies[0]
	if len(s.replies) > 1 {
		s.replies = s.replies[1:]
	}
	return r, nil
}

const threePoints = `{"points":[
 {"title":"A","text":"Lord, one.","scripture":"Psalm 23:1"},
 {"title":"B","text":"Lord, two.","scripture":"nonsense"},
 {"title":"C","text":"","scripture":""}]}`

func TestWritePoints_RetriesOnceWithTheReason(t *testing.T) {
	m := &scripted{replies: []string{`{"points":[]}`, threePoints}}
	got, err := writePoints(context.Background(), m, SuggestionBrief{Today: time.Now()})
	if err != nil || len(got) != 3 {
		t.Fatalf("got %v, %v", got, err)
	}
	if got[1].Scripture != "" || got[0].Scripture != "Psalm 23:1" {
		t.Errorf("scriptures = %q, %q", got[0].Scripture, got[1].Scripture)
	}
	if len(m.sent) != 2 {
		t.Fatalf("asked %d times", len(m.sent))
	}
	last := m.sent[1][len(m.sent[1])-1].Content
	if !strings.Contains(last, "between 3 and 5") {
		t.Errorf("second ask did not say what was wrong: %q", last)
	}
}

func TestWritePoints_FailsAfterTwoBadAnswers(t *testing.T) {
	m := &scripted{replies: []string{`not json`, `{"points":[{"title":"only one"}]}`}}
	_, err := writePoints(context.Background(), m, SuggestionBrief{Today: time.Now()})
	ae, ok := apperr.As(err)
	if !ok || ae.Code != ErrSuggestionsFailed.Code || ae.Err == nil {
		t.Fatalf("err = %v", err)
	}
	if len(m.sent) != 2 {
		t.Errorf("asked %d times, want 2", len(m.sent))
	}
}

func TestWritePoints_ADownModelIsNotAskedAgain(t *testing.T) {
	m := &scripted{err: errors.New("503 from groq")}
	_, err := writePoints(context.Background(), m, SuggestionBrief{Today: time.Now()})
	ae, ok := apperr.As(err)
	if !ok || ae.Code != ErrSuggestionsFailed.Code || strings.Contains(ae.Message, "groq") {
		t.Fatalf("err = %v", err)
	}
	if len(m.sent) != 1 {
		t.Errorf("asked %d times, want 1", len(m.sent))
	}
}

func TestCanned_AnswersAValidSet(t *testing.T) {
	for i := 0; i < 20; i++ {
		got, err := writePoints(context.Background(), NewCanned(), SuggestionBrief{Today: time.Now()})
		if err != nil || len(got) < 3 {
			t.Fatalf("canned: %v, %v", got, err)
		}
	}
}

func TestSuggestionModel(t *testing.T) {
	if SuggestionModel(nil, "production", nilLogger()) != nil {
		t.Error("production without a provider must have no model")
	}
	if SuggestionModel(nil, "development", nilLogger()) == nil {
		t.Error("development without a provider should have the canned model")
	}
	if SuggestionModel(&ai.Writer{}, "production", nilLogger()) == nil {
		t.Error("a provider should give a model")
	}
}
