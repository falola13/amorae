package challenges_test

import (
	"context"
	"errors"
	"log/slog"
	"math/rand/v2"
	"testing"
	"time"

	"github.com/google/uuid"

	"github.com/falola13/amorae/apps/api/internal/modules/challenges"
	"github.com/falola13/amorae/apps/api/internal/platform/ai"
	"github.com/falola13/amorae/apps/api/internal/platform/database"
	"github.com/falola13/amorae/apps/api/internal/platform/database/dbtest"
)

// ideaModel answers every request with the same idea.
type ideaModel struct {
	reply string
	asks  int
}

func (m *ideaModel) JSON(context.Context, []ai.Message, float64) (string, error) {
	m.asks++
	return m.reply, nil
}

const togetherCount = `{"title":"Eight glasses a day","why":"A small habit to cheer each other on with.",
"category":"health","kind":"together","days":5,"measure":"count","unit":"glasses","daily_target":8,
"prompts":["Drink eight glasses today."]}`

const mineLog = `{"title":"Minutes outside","why":"Fresh air, written down.","category":"rest","kind":"mine",
"days":3,"measure":"log","unit":"minutes","daily_target":null,"prompts":["Go outside.","Again.","Once more."]}`

type pokes struct{ n int }

func (p *pokes) Poke() { p.n++ }

type ideasFixture struct {
	db       *database.DB
	svc      *challenges.Service
	ideas    *challenges.Ideas
	model    *ideaModel
	clk      *clock
	poked    *pokes
	coupleID uuid.UUID
	a, b     uuid.UUID
	agreed   bool
}

func newIdeas(t *testing.T, reply string) *ideasFixture {
	t.Helper()
	db := dbtest.New(t)
	coupleID, a, b := pair(t, db, "Africa/Lagos")
	clk := &clock{t: time.Date(2026, 12, 18, 11, 0, 0, 0, time.UTC)}
	repo := challenges.NewPostgresRepository(db)
	model := &ideaModel{reply: reply}
	poked := &pokes{}
	f := &ideasFixture{
		db:       db,
		svc:      challenges.NewService(repo, fixedCouple{coupleID}, clk.now, poked),
		model:    model,
		clk:      clk,
		poked:    poked,
		coupleID: coupleID, a: a, b: b,
		agreed: true,
	}
	f.ideas = challenges.NewIdeas(repo, fixedCouple{coupleID}, model, f.permission, clk.now, poked, slog.New(slog.DiscardHandler), rand.New(rand.NewPCG(1, 2)))
	return f
}

func (f *ideasFixture) permission(context.Context, uuid.UUID) (bool, error) { return f.agreed, nil }

func TestIdeas_WaitForBothToAgree(t *testing.T) {
	f := newIdeas(t, togetherCount)
	ctx := context.Background()
	idea, err := f.ideas.Ask(ctx, f.a)
	if err != nil {
		t.Fatal(err)
	}
	asked := f.model.asks
	f.agreed = false
	if _, err := f.ideas.Ask(ctx, f.a); !errors.Is(err, ai.ErrNotAgreed) {
		t.Errorf("asking: %v", err)
	}
	if _, err := f.ideas.Tweak(ctx, f.a, idea.ID, "shorter"); !errors.Is(err, ai.ErrNotAgreed) {
		t.Errorf("changing: %v", err)
	}
	if err := f.ideas.Dismiss(ctx, f.a, idea.ID); err != nil {
		t.Fatal(err)
	}
	if err := f.ideas.Dismiss(ctx, f.b, idea.ID); err != nil {
		t.Fatal(err)
	}
	// The schedule too, however often it comes round.
	now := f.clk.t
	for range 20 {
		next, err := f.ideas.Run(ctx, now)
		if err != nil {
			t.Fatal(err)
		}
		if !next.After(now) {
			t.Fatalf("next look at %s is not after %s", next, now)
		}
		now = next
	}
	if f.model.asks != asked {
		t.Errorf("the model was asked %d times without a yes from both", f.model.asks-asked)
	}
}

func isErr(t *testing.T, err, want error) {
	t.Helper()
	if !errors.Is(err, want) {
		t.Fatalf("err = %v, want %v", err, want)
	}
}

// Accepting a together idea proposes it; only the partner can answer; yes
// makes it active from today, and the idea is gone for both of them.
func TestIdeas_AcceptProposeRespond(t *testing.T) {
	f := newIdeas(t, togetherCount)
	ctx := context.Background()

	s, err := f.ideas.Ask(ctx, f.a)
	if err != nil {
		t.Fatal(err)
	}
	if s.TweaksLeft != 5 || !s.ExpiresAt.Equal(s.CreatedAt.Add(72*time.Hour)) || s.Days != 5 {
		t.Errorf("suggestion = %+v", s)
	}
	if cur, ok, err := f.ideas.Current(ctx, f.b); err != nil || !ok || cur.ID != s.ID {
		t.Fatalf("partner's current = %+v, %v, %v", cur, ok, err)
	}

	v, err := f.ideas.Accept(ctx, f.a, s.ID, challenges.AcceptInput{})
	if err != nil {
		t.Fatal(err)
	}
	if v.Status != challenges.StatusProposed || !v.AI || v.Measure != challenges.MeasureCount ||
		v.Unit != "glasses" || *v.DailyTarget != 8 || v.Category != "health" || len(v.Days) != 5 || v.CreatedBy != f.a {
		t.Errorf("proposed = %+v", v.Challenge)
	}
	if f.poked.n == 0 {
		t.Error("the partner was not poked about the proposal")
	}
	if _, ok, _ := f.ideas.Current(ctx, f.b); ok {
		t.Error("a taken idea is still showing")
	}
	// It shows among what is going, and can't be marked yet.
	active, _ := f.svc.Active(ctx, f.a)
	if len(active) != 1 || active[0].Status != challenges.StatusProposed {
		t.Fatalf("active = %+v", active)
	}
	_, err = f.svc.MarkValue(ctx, f.a, v.ID, 1, nil, nil, nil, ptrF(8))
	isErr(t, err, challenges.ErrAwaitingAnswer)

	// The proposer cannot answer their own.
	_, err = f.svc.Respond(ctx, f.a, v.ID, true)
	isErr(t, err, challenges.ErrNotYoursToAnswer)

	f.clk.advance(48 * time.Hour)
	got, err := f.svc.Respond(ctx, f.b, v.ID, true)
	if err != nil {
		t.Fatal(err)
	}
	if got.Status != challenges.StatusActive || !got.StartedOn.Equal(got.Today) {
		t.Errorf("accepted = %s from %s (today %s)", got.Status, got.StartedOn, got.Today)
	}
	// Answered once is answered.
	_, err = f.svc.Respond(ctx, f.b, v.ID, false)
	isErr(t, err, challenges.ErrNotYoursToAnswer)

	// Count days: reaching the target is done, short of it is a number only.
	day, err := f.svc.MarkValue(ctx, f.b, v.ID, 1, nil, nil, nil, ptrF(6))
	if err != nil {
		t.Fatal(err)
	}
	if _, marked := day.Days[0].MarkFor(f.b); marked || day.Days[0].Values[f.b] != 6 {
		t.Errorf("short of the target: marks %v values %v", day.Days[0].Marks, day.Days[0].Values)
	}
	day, err = f.svc.MarkValue(ctx, f.b, v.ID, 1, nil, nil, nil, ptrF(9))
	if err != nil {
		t.Fatal(err)
	}
	if m, _ := day.Days[0].MarkFor(f.b); m != challenges.MarkDone || day.Days[0].Values[f.b] != 9 {
		t.Errorf("over the target: marks %v values %v", day.Days[0].Marks, day.Days[0].Values)
	}
	// Taking it back takes the number too, and leaves nothing behind.
	day, err = f.svc.MarkValue(ctx, f.b, v.ID, 1, ptrB(false), nil, nil, nil)
	if err != nil {
		t.Fatal(err)
	}
	if _, has := day.Days[0].Values[f.b]; has {
		t.Errorf("the number stayed after taking the day back: %v", day.Days[0].Values)
	}
}

func ptrF(v float64) *float64 { return &v }
func ptrB(v bool) *bool       { return &v }

// Not now keeps it as declined: not going, not among what they did. A
// proposal can be withdrawn by whoever made it, and only them.
func TestIdeas_DeclineAndWithdraw(t *testing.T) {
	f := newIdeas(t, togetherCount)
	ctx := context.Background()

	first, _ := f.ideas.Ask(ctx, f.a)
	v, err := f.ideas.Accept(ctx, f.a, first.ID, challenges.AcceptInput{})
	if err != nil {
		t.Fatal(err)
	}
	got, err := f.svc.Respond(ctx, f.b, v.ID, false)
	if err != nil || got.Status != challenges.StatusDeclined {
		t.Fatalf("declined = %v, %v", got.Status, err)
	}

	second, _ := f.ideas.Ask(ctx, f.a)
	w, err := f.ideas.Accept(ctx, f.a, second.ID, challenges.AcceptInput{})
	if err != nil {
		t.Fatal(err)
	}
	isErr(t, f.svc.Leave(ctx, f.b, w.ID), challenges.ErrNotFound)
	if err := f.svc.Leave(ctx, f.a, w.ID); err != nil {
		t.Fatalf("withdrawing: %v", err)
	}

	active, _ := f.svc.Active(ctx, f.a)
	past, _ := f.svc.Past(ctx, f.a)
	if len(active) != 0 || len(past) != 0 {
		t.Errorf("active = %d, past = %d; a declined or withdrawn proposal is neither", len(active), len(past))
	}
}

// At most MaxProposed waiting at once; a "mine" idea starts straight away.
func TestIdeas_ProposalCapAndMine(t *testing.T) {
	f := newIdeas(t, togetherCount)
	ctx := context.Background()
	for i := 0; i < challenges.MaxProposed; i++ {
		s, _ := f.ideas.Ask(ctx, f.a)
		if _, err := f.ideas.Accept(ctx, f.a, s.ID, challenges.AcceptInput{}); err != nil {
			t.Fatal(err)
		}
	}
	s, err := f.ideas.Ask(ctx, f.a)
	if err != nil {
		t.Fatal(err)
	}
	_, err = f.ideas.Accept(ctx, f.a, s.ID, challenges.AcceptInput{})
	isErr(t, err, challenges.ErrTooManyProposed)
	// The refusal undid the take: the idea is still there to adjust.
	if _, ok, _ := f.ideas.Current(ctx, f.a); !ok {
		t.Error("a refused accept used up the idea")
	}

	v, err := f.ideas.Accept(ctx, f.a, s.ID, challenges.AcceptInput{Kind: ptrS("mine"), Days: ptrI(3), Title: ptrS("Water")})
	if err != nil {
		t.Fatal(err)
	}
	if v.Status != challenges.StatusActive || v.Kind != challenges.KindMine || len(v.Days) != 3 || v.Title != "Water" {
		t.Errorf("mine = %s %s %d %q", v.Status, v.Kind, len(v.Days), v.Title)
	}
}

func ptrS(v string) *string { return &v }
func ptrI(v int) *int       { return &v }

// Three asks a day per couple, counted on their own calendar; each replaces
// the one before.
func TestIdeas_AskLimitAndReplace(t *testing.T) {
	f := newIdeas(t, mineLog)
	ctx := context.Background()
	var last challenges.Suggestion
	for i := 0; i < challenges.IdeasPerDay; i++ {
		s, err := f.ideas.Ask(ctx, f.b)
		if err != nil {
			t.Fatalf("ask %d: %v", i+1, err)
		}
		last = s
	}
	_, err := f.ideas.Ask(ctx, f.a)
	isErr(t, err, challenges.ErrIdeasToday)
	if cur, _, _ := f.ideas.Current(ctx, f.a); cur.ID != last.ID {
		t.Error("the newest idea did not replace the others")
	}
	if len(cur(t, f).Prompts) != 3 {
		t.Error("per-day prompts were not kept")
	}

	// Lagos midnight is 23:00 UTC: the next day has three more.
	f.clk.t = time.Date(2026, 12, 18, 23, 30, 0, 0, time.UTC)
	if _, err := f.ideas.Ask(ctx, f.a); err != nil {
		t.Errorf("the next local day was still counted as today: %v", err)
	}
}

func cur(t *testing.T, f *ideasFixture) challenges.Suggestion {
	t.Helper()
	s, ok, err := f.ideas.Current(context.Background(), f.a)
	if err != nil || !ok {
		t.Fatalf("current: %v %v", ok, err)
	}
	return s
}

// A tweak keeps the id and spends a change; none left is refused.
func TestIdeas_TweakSpendsChanges(t *testing.T) {
	f := newIdeas(t, togetherCount)
	ctx := context.Background()
	s, _ := f.ideas.Ask(ctx, f.a)
	for want := 4; want >= 0; want-- {
		got, err := f.ideas.Tweak(ctx, f.b, s.ID, "Make it fewer glasses")
		if err != nil {
			t.Fatal(err)
		}
		if got.ID != s.ID || got.TweaksLeft != want {
			t.Fatalf("tweak: id %v left %d, want %d", got.ID, got.TweaksLeft, want)
		}
	}
	_, err := f.ideas.Tweak(ctx, f.b, s.ID, "Again")
	isErr(t, err, challenges.ErrNoTweaksLeft)
}

// "Not this one" is per person; once both have said it, it is closed.
func TestIdeas_DismissIsPerPerson(t *testing.T) {
	f := newIdeas(t, togetherCount)
	ctx := context.Background()
	s, _ := f.ideas.Ask(ctx, f.a)

	if err := f.ideas.Dismiss(ctx, f.a, s.ID); err != nil {
		t.Fatal(err)
	}
	if _, ok, _ := f.ideas.Current(ctx, f.a); ok {
		t.Error("still showing to the one who dismissed it")
	}
	if _, ok, _ := f.ideas.Current(ctx, f.b); !ok {
		t.Error("gone for the partner too")
	}
	if err := f.ideas.Dismiss(ctx, f.b, s.ID); err != nil {
		t.Fatal(err)
	}
	_, err := f.ideas.Accept(ctx, f.a, s.ID, challenges.AcceptInput{})
	isErr(t, err, challenges.ErrNoSuggestion)

	// Expired: three days on, it is no longer there to take.
	s2, _ := f.ideas.Ask(ctx, f.a)
	f.clk.advance(72 * time.Hour)
	_, err = f.ideas.Accept(ctx, f.a, s2.ID, challenges.AcceptInput{})
	isErr(t, err, challenges.ErrNoSuggestion)
}

// The schedule: a couple first seen is booked one to three days out; once
// that moment comes, the pass writes a scheduled idea and books the next.
// The test database is shared, so only this couple's rows are looked at.
func TestIdeas_RunSchedules(t *testing.T) {
	f := newIdeas(t, togetherCount)
	ctx := context.Background()
	now := f.clk.now()

	if _, err := f.ideas.Run(ctx, now); err != nil {
		t.Fatal(err)
	}
	first := nextAt(t, f)
	if first.Before(now.Add(24*time.Hour)) || first.After(now.Add(96*time.Hour)) {
		t.Fatalf("first idea booked %s after now", first.Sub(now))
	}
	if n := ideasFor(t, f); n != 0 {
		t.Error("an idea was written before its moment")
	}

	due := first.Add(time.Minute)
	if _, err := f.ideas.Run(ctx, due); err != nil {
		t.Fatal(err)
	}
	if n := ideasFor(t, f); n != 1 {
		t.Fatalf("ideas = %d, want 1", n)
	}
	var source string
	if err := f.db.Q(ctx).QueryRow(ctx, `SELECT source FROM challenge_suggestions WHERE couple_id = $1`, f.coupleID).Scan(&source); err != nil || source != "scheduled" {
		t.Fatalf("source = %q, %v", source, err)
	}
	second := nextAt(t, f)
	if second.Before(due.Add(60*time.Hour)) || second.After(due.Add(108*time.Hour+24*time.Hour)) {
		t.Errorf("next idea booked %s after the last", second.Sub(due))
	}

	// Due again while that one is still open: nothing new, tried again a
	// few hours on.
	if _, err := f.db.Q(ctx).Exec(ctx, `UPDATE challenge_idea_schedule SET next_at = $2 WHERE couple_id = $1`, f.coupleID, due.Add(time.Hour)); err != nil {
		t.Fatal(err)
	}
	later := due.Add(2 * time.Hour)
	if _, err := f.ideas.Run(ctx, later); err != nil {
		t.Fatal(err)
	}
	if n := ideasFor(t, f); n != 1 {
		t.Errorf("an idea was written while one was waiting: %d", n)
	}
	if retry := nextAt(t, f); retry.Before(later.Add(3*time.Hour)) || retry.After(later.Add(6*time.Hour+24*time.Hour)) {
		t.Errorf("retry booked %s on", retry.Sub(later))
	}
}

func ideasFor(t *testing.T, f *ideasFixture) int {
	t.Helper()
	var n int
	if err := f.db.Q(context.Background()).QueryRow(context.Background(),
		`SELECT count(*) FROM challenge_suggestions WHERE couple_id = $1`, f.coupleID).Scan(&n); err != nil {
		t.Fatalf("counting ideas: %v", err)
	}
	return n
}

func nextAt(t *testing.T, f *ideasFixture) time.Time {
	t.Helper()
	var at time.Time
	if err := f.db.Q(context.Background()).QueryRow(context.Background(),
		`SELECT next_at FROM challenge_idea_schedule WHERE couple_id = $1`, f.coupleID).Scan(&at); err != nil {
		t.Fatalf("schedule: %v", err)
	}
	return at
}
