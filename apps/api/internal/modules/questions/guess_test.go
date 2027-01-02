package questions_test

import (
	"context"
	"log/slog"
	"net/http"
	"strings"
	"testing"
	"time"

	"github.com/google/uuid"

	"github.com/falola13/amorae/apps/api/internal/modules/questions"
	"github.com/falola13/amorae/apps/api/internal/platform/database/dbtest"
)

// fakeJudge stands in for the model: it counts how often it was asked, can
// be told to fail, and says the same thing every time so a test can tell a
// stored reading from a fresh one.
type fakeJudge struct {
	calls  int
	rounds [][]questions.Round
	fail   error
	say    []questions.Reading
}

func (f *fakeJudge) Read(_ context.Context, rounds []questions.Round) ([]questions.Reading, error) {
	f.calls++
	f.rounds = append(f.rounds, rounds)
	if f.fail != nil {
		return nil, f.fail
	}
	if f.say != nil {
		return f.say, nil
	}
	out := make([]questions.Reading, len(rounds))
	for i := range rounds {
		out[i] = questions.Reading{Verdict: questions.VerdictClose, Note: "You both named the evening."}
	}
	return out, nil
}

const (
	adaAnswer = "The night the power went out and we ate by candlelight."
	adaGuess  = "He will say the drive back from Ibadan."
	boAnswer  = "The drive back from Ibadan with the windows down."
	boGuess   = "She will say the night the power went out."
)

func TestGuess_IsSealedAndCannotBeWrittenAfterTheReveal(t *testing.T) {
	db := dbtest.New(t)
	coupleID, ada, bo := pair(t, db)
	clock := time.Date(2026, 11, 20, 9, 0, 0, 0, time.UTC)
	svc := questions.NewService(questions.NewPostgresRepository(db),
		couplesOf{ada: coupleID, bo: coupleID}, func() time.Time { return clock }, nil, nil, bothAgreed, slog.New(slog.DiscardHandler))
	app := newAPI(t, svc)

	t.Run("a guess may be written while theirs is sealed", func(t *testing.T) {
		e, _ := app.today(ada)
		if !e.CanGuess {
			t.Fatal("nobody has answered and a guess is already refused")
		}
		if code, raw := app.answerGuessing(ada, adaAnswer, adaGuess); code != http.StatusOK {
			t.Fatalf("PUT with a guess = %d: %s", code, raw)
		}
	})

	t.Run("their guess is sealed with their answer", func(t *testing.T) {
		e, raw := app.today(bo)
		if e.Theirs != nil {
			t.Fatalf("Ada's answer reached Bo before he answered: %+v", e.Theirs)
		}
		// The guess names what Ada thinks Bo will say. Leaking it would hand
		// Bo half the game.
		if strings.Contains(raw, adaGuess) || strings.Contains(raw, "Ibadan") {
			t.Fatalf("a sealed guess leaked into the body: %s", raw)
		}
		if !e.CanGuess {
			t.Error("Bo has not answered yet and is already refused a guess")
		}
	})

	t.Run("answering opens both the answer and the guess beside it", func(t *testing.T) {
		if code, raw := app.answerGuessing(bo, boAnswer, boGuess); code != http.StatusOK {
			t.Fatalf("PUT with a guess = %d: %s", code, raw)
		}
		e, _ := app.today(bo)
		if e.Theirs == nil || e.Theirs.Text != adaAnswer {
			t.Fatalf("Bo cannot see Ada's answer: %+v", e)
		}
		if e.Theirs.Guess != adaGuess {
			t.Errorf("Ada's guess = %q, want %q", e.Theirs.Guess, adaGuess)
		}
		if e.Mine == nil || e.Mine.Guess != boGuess {
			t.Errorf("Bo's own guess = %+v", e.Mine)
		}
		if e.CanGuess {
			t.Error("the answers are open and a guess is still allowed")
		}
	})

	t.Run("a guess is refused once the answers are open", func(t *testing.T) {
		code, raw := app.answerGuessing(bo, boAnswer, "She will say something else entirely")
		if code != http.StatusBadRequest {
			t.Fatalf("late guess = %d, want 400: %s", code, raw)
		}
		e, _ := app.today(bo)
		if e.Mine.Guess != boGuess {
			t.Errorf("the refused guess still landed: %q", e.Mine.Guess)
		}
	})

	t.Run("rewriting the answer afterwards leaves the guess alone", func(t *testing.T) {
		app.answer(bo, "The drive back from Ibadan, windows down, both of us singing.")
		e, _ := app.today(bo)
		if e.Mine.Guess != boGuess {
			t.Errorf("rewriting the answer changed the guess to %q", e.Mine.Guess)
		}
	})
}

func TestGuess_PlayingIsOptional(t *testing.T) {
	db := dbtest.New(t)
	coupleID, ada, bo := pair(t, db)
	clock := time.Date(2026, 11, 21, 9, 0, 0, 0, time.UTC)
	svc := questions.NewService(questions.NewPostgresRepository(db),
		couplesOf{ada: coupleID, bo: coupleID}, func() time.Time { return clock }, nil, nil, bothAgreed, slog.New(slog.DiscardHandler))
	app := newAPI(t, svc)

	// One plays, one does not. An empty guess is "I would rather just answer".
	if code, raw := app.answerGuessing(ada, adaAnswer, "   "); code != http.StatusOK {
		t.Fatalf("empty guess = %d: %s", code, raw)
	}
	app.answer(bo, boAnswer)

	e, _ := app.today(bo)
	if e.Theirs == nil || e.Theirs.Guess != "" {
		t.Errorf("a blank guess was stored as %q", e.Theirs.Guess)
	}
	if e.CanJudge {
		t.Error("there is nothing to read and a reading is offered anyway")
	}
}

func TestGuess_Reading(t *testing.T) {
	db := dbtest.New(t)
	coupleID, ada, bo := pair(t, db)
	clock := time.Date(2026, 11, 22, 9, 0, 0, 0, time.UTC)
	judge := &fakeJudge{}
	svc := questions.NewService(questions.NewPostgresRepository(db),
		couplesOf{ada: coupleID, bo: coupleID}, func() time.Time { return clock }, nil, judge, bothAgreed, slog.New(slog.DiscardHandler))
	app := newAPI(t, svc)

	app.answerGuessing(ada, adaAnswer, adaGuess)

	t.Run("nothing is read while one answer is still sealed", func(t *testing.T) {
		e, _ := app.today(ada)
		if e.CanJudge {
			t.Error("a reading is offered before both have answered")
		}
		if _, _ = app.reading(ada); judge.calls != 0 {
			t.Errorf("the judge was asked %d times with half the day sealed", judge.calls)
		}
	})

	app.answerGuessing(bo, boAnswer, boGuess)

	t.Run("both guesses are read in one call", func(t *testing.T) {
		e, _ := app.today(ada)
		if !e.CanJudge {
			t.Fatal("both answered with guesses and no reading is offered")
		}
		e, _ = app.reading(ada)
		if judge.calls != 1 {
			t.Fatalf("the judge was asked %d times, want 1", judge.calls)
		}
		if len(judge.rounds[0]) != 2 {
			t.Fatalf("one call carried %d rounds, want 2", len(judge.rounds[0]))
		}
		if e.Mine.Verdict != questions.VerdictClose || e.Mine.Note == "" {
			t.Errorf("Ada's own reading = %+v", e.Mine)
		}
		if e.Theirs.Verdict != questions.VerdictClose {
			t.Errorf("Bo's reading = %+v", e.Theirs)
		}
		if e.CanJudge {
			t.Error("everything is read and a reading is still offered")
		}
	})

	t.Run("a guess is read against the answer it was aiming at", func(t *testing.T) {
		for _, r := range judge.rounds[0] {
			if r.Guess == adaGuess && r.Answer != boAnswer {
				t.Errorf("Ada's guess was read against %q", r.Answer)
			}
			if r.Guess == boGuess && r.Answer != adaAnswer {
				t.Errorf("Bo's guess was read against %q", r.Answer)
			}
		}
	})

	t.Run("the other partner finds it already read", func(t *testing.T) {
		e, _ := app.reading(bo)
		if judge.calls != 1 {
			t.Errorf("the judge was asked again: %d calls", judge.calls)
		}
		if e.Mine.Verdict == "" {
			t.Errorf("Bo sees no reading of his own guess: %+v", e.Mine)
		}
	})
}

func TestGuess_ReadingFailureIsNotTheCouplesProblem(t *testing.T) {
	db := dbtest.New(t)
	coupleID, ada, bo := pair(t, db)
	clock := time.Date(2026, 11, 23, 9, 0, 0, 0, time.UTC)
	judge := &fakeJudge{fail: context.DeadlineExceeded}
	svc := questions.NewService(questions.NewPostgresRepository(db),
		couplesOf{ada: coupleID, bo: coupleID}, func() time.Time { return clock }, nil, judge, bothAgreed, slog.New(slog.DiscardHandler))
	app := newAPI(t, svc)

	app.answerGuessing(ada, adaAnswer, adaGuess)
	app.answerGuessing(bo, boAnswer, boGuess)

	// The day still comes back whole, with the two answers and the two
	// guesses — the reading is a flourish, not the game.
	e, _ := app.reading(ada)
	if e.Theirs == nil || e.Theirs.Text != boAnswer || e.Mine.Guess != adaGuess {
		t.Fatalf("a failed reading took the day with it: %+v", e)
	}
	if e.Mine.Verdict != "" {
		t.Errorf("a failed reading left a verdict: %q", e.Mine.Verdict)
	}
	if !e.CanJudge {
		t.Error("a failed reading cannot be asked for again")
	}
}

func TestGuess_NoJudgeConfigured(t *testing.T) {
	db := dbtest.New(t)
	coupleID, ada, bo := pair(t, db)
	clock := time.Date(2026, 11, 24, 9, 0, 0, 0, time.UTC)
	svc := questions.NewService(questions.NewPostgresRepository(db),
		couplesOf{ada: coupleID, bo: coupleID}, func() time.Time { return clock }, nil, nil, bothAgreed, slog.New(slog.DiscardHandler))
	app := newAPI(t, svc)

	app.answerGuessing(ada, adaAnswer, adaGuess)
	app.answerGuessing(bo, boAnswer, boGuess)

	e, _ := app.today(ada)
	if e.CanJudge {
		t.Error("a reading is offered with nothing configured to give one")
	}
	// Asking anyway is not an error: it just returns the day as it stands.
	e, _ = app.reading(ada)
	if e.Theirs == nil || e.Theirs.Guess != boGuess {
		t.Fatalf("the day came back wrong: %+v", e)
	}
}

func TestParseReadings(t *testing.T) {
	long := strings.Repeat("word ", 60)
	cases := []struct {
		name string
		said []questions.SaidReading
		want int
		ok   bool
	}{
		{"a clean pair", []questions.SaidReading{{Round: 1, Verdict: "spot_on", Note: "Same evening."}, {Round: 2, Verdict: "wide", Note: "Different day."}}, 2, true},
		{"a verdict the model invented", []questions.SaidReading{{Round: 1, Verdict: "very_close", Note: "n"}}, 1, false},
		{"too few readings", []questions.SaidReading{{Round: 1, Verdict: "close", Note: "n"}}, 2, false},
		{"too many readings", []questions.SaidReading{{Round: 1, Verdict: "close"}, {Round: 2, Verdict: "close"}}, 1, false},
		{"shouting", []questions.SaidReading{{Round: 1, Verdict: "  SPOT_ON  ", Note: "n"}}, 1, true},
		// Without a round to pair on, these three would all have been taken
		// as a clean pair and read to the wrong person.
		{"no round named", []questions.SaidReading{{Verdict: "close", Note: "n"}}, 1, false},
		{"a round nobody asked about", []questions.SaidReading{{Round: 1, Verdict: "close", Note: "n"}, {Round: 3, Verdict: "wide", Note: "n"}}, 2, false},
		{"the same round twice", []questions.SaidReading{{Round: 2, Verdict: "close", Note: "n"}, {Round: 2, Verdict: "wide", Note: "n"}}, 2, false},
	}
	for _, c := range cases {
		t.Run(c.name, func(t *testing.T) {
			got, err := questions.ParseReadings(c.said, c.want)
			if c.ok != (err == nil) {
				t.Fatalf("err = %v, want ok = %v", err, c.ok)
			}
			if c.ok && len(got) != c.want {
				t.Fatalf("got %d readings, want %d", len(got), c.want)
			}
		})
	}

	t.Run("readings listed out of order are put back in round order", func(t *testing.T) {
		got, err := questions.ParseReadings([]questions.SaidReading{
			{Round: 2, Verdict: "wide", Note: "Second."},
			{Round: 1, Verdict: "spot_on", Note: "First."},
		}, 2)
		if err != nil {
			t.Fatalf("err = %v", err)
		}
		if got[0].Note != "First." || got[1].Note != "Second." {
			t.Errorf("readings came back in the order the model listed them: %+v", got)
		}
	})

	t.Run("a note that ran on is cut", func(t *testing.T) {
		got, err := questions.ParseReadings([]questions.SaidReading{{Round: 1, Verdict: "close", Note: long}}, 1)
		if err != nil {
			t.Fatalf("err = %v", err)
		}
		if n := len([]rune(got[0].Note)); n > 121 {
			t.Errorf("note is %d runes long", n)
		}
		if !strings.HasSuffix(got[0].Note, "…") {
			t.Errorf("a cut note does not say it was cut: %q", got[0].Note)
		}
	})
}

// bothAgreed is two people who have said yes to their words being sent.
func bothAgreed(context.Context, uuid.UUID) (bool, error) { return true, nil }

func TestGuess_ReadingWaitsForBothToAgree(t *testing.T) {
	db := dbtest.New(t)
	coupleID, ada, bo := pair(t, db)
	clock := time.Date(2026, 11, 25, 9, 0, 0, 0, time.UTC)
	judge, agreed := &fakeJudge{}, false
	svc := questions.NewService(questions.NewPostgresRepository(db),
		couplesOf{ada: coupleID, bo: coupleID}, func() time.Time { return clock }, nil, judge,
		func(context.Context, uuid.UUID) (bool, error) { return agreed, nil }, slog.New(slog.DiscardHandler))
	ctx := context.Background()
	app := newAPI(t, svc)
	app.answerGuessing(ada, adaAnswer, adaGuess)
	if e, err := svc.Today(ctx, ada); err != nil || e.JudgeNeedsYes {
		t.Errorf("asked for a yes with nothing to read: %+v %v", e, err)
	}
	app.answerGuessing(bo, boAnswer, boGuess)

	e, err := svc.Judge(ctx, ada)
	if err != nil || judge.calls != 0 || e.CanJudge || !e.JudgeNeedsYes || e.Theirs == nil {
		t.Fatalf("without a yes: %+v, %v, %d calls", e, err, judge.calls)
	}
	agreed = true
	e, err = svc.Judge(ctx, ada)
	if err != nil || judge.calls != 1 || e.JudgeNeedsYes || e.Mine.Verdict == "" {
		t.Errorf("after a yes from both: %+v, %v, %d calls", e, err, judge.calls)
	}
}
