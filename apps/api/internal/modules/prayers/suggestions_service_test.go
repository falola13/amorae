package prayers_test

import (
	"context"
	"encoding/json"
	"errors"
	"log/slog"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"

	"github.com/google/uuid"

	"github.com/falola13/amorae/apps/api/internal/modules/prayers"
	"github.com/falola13/amorae/apps/api/internal/platform/ai"
	"github.com/falola13/amorae/apps/api/internal/platform/apperr"
	"github.com/falola13/amorae/apps/api/internal/platform/authctx"
	"github.com/falola13/amorae/apps/api/internal/platform/database/dbtest"
	"github.com/falola13/amorae/apps/api/internal/platform/httpx"
	"github.com/falola13/amorae/apps/api/internal/platform/metrics"
)

// fakeModel answers every ask with the same reply and keeps what it was sent.
type fakeModel struct {
	reply string
	err   error
	asks  [][]ai.Message
}

func (m *fakeModel) JSON(_ context.Context, msgs []ai.Message, _ float64) (string, error) {
	m.asks = append(m.asks, msgs)
	return m.reply, m.err
}

const goodReply = `{"points":[
 {"title":"Peace before Thursday","text":"Lord, steady us.","scripture":"Philippians 4:6-7"},
 {"title":"Thanks for the job news","text":"Father, thank you.","scripture":""},
 {"title":"Gentleness at home","text":"Lord, make us kind.","scripture":"Ephesians 4:2"}]}`

type memRepo struct {
	used, limitSeen, refunds int
	facts                    prayers.SuggestionFacts
}

func (r *memRepo) SpendSuggestion(_ context.Context, _ uuid.UUID, _ time.Time, limit int) (bool, error) {
	r.limitSeen = limit
	if r.used >= limit {
		return false, nil
	}
	r.used++
	return true, nil
}
func (r *memRepo) RefundSuggestion(context.Context, uuid.UUID, time.Time) error {
	r.used--
	r.refunds++
	return nil
}
func (r *memRepo) SuggestionFacts(context.Context, uuid.UUID, uuid.UUID, time.Time, time.Time, time.Time) (prayers.SuggestionFacts, error) {
	return r.facts, nil
}

func ctxFor(ada, ben uuid.UUID) prayers.CoupleContext {
	now := time.Now()
	return prayers.CoupleContext{CoupleID: uuid.New(), Location: time.UTC,
		Members: []prayers.Member{{UserID: ada, JoinedAt: now}, {UserID: ben, JoinedAt: now.Add(time.Hour)}}}
}

var noon = func() time.Time { return time.Date(2026, 12, 18, 12, 0, 0, 0, time.UTC) }

func TestSuggestions_Suggest(t *testing.T) {
	ada, ben := uuid.New(), uuid.New()
	log := slog.New(slog.DiscardHandler)
	ctx := context.Background()

	t.Run("gives points and spends one of the day", func(t *testing.T) {
		repo, model := &memRepo{}, &fakeModel{reply: goodReply}
		s := prayers.NewSuggestions(repo, fakeCouples{ctxFor(ada, ben)}, model, bothAgreed, noon, log)
		got, err := s.Suggest(ctx, ada, "  shorter ")
		if err != nil || len(got) != 3 {
			t.Fatalf("got %v, %v", got, err)
		}
		if repo.used != 1 || repo.limitSeen != prayers.SuggestionsPerDay {
			t.Errorf("used %d, limit %d", repo.used, repo.limitSeen)
		}
		if brief := model.asks[0][1].Content; !strings.Contains(brief, `"shorter"`) || !strings.Contains(brief, "Advent") {
			t.Errorf("brief = %q", brief)
		}
	})

	t.Run("stops at the day's limit with its own words, and does not ask the model", func(t *testing.T) {
		repo, model := &memRepo{used: prayers.SuggestionsPerDay}, &fakeModel{reply: goodReply}
		s := prayers.NewSuggestions(repo, fakeCouples{ctxFor(ada, ben)}, model, bothAgreed, noon, log)
		_, err := s.Suggest(ctx, ada, "")
		ae, ok := apperr.As(err)
		if !ok || ae.Kind != apperr.KindRateLimited || ae.Code != "suggestions_limit" || ae.RetryAfter != 12*time.Hour {
			t.Fatalf("err = %#v", err)
		}
		if len(model.asks) != 0 {
			t.Error("the model was asked after the limit")
		}
	})

	t.Run("a failed ask is given back", func(t *testing.T) {
		repo, model := &memRepo{}, &fakeModel{reply: `{"points":[]}`}
		s := prayers.NewSuggestions(repo, fakeCouples{ctxFor(ada, ben)}, model, bothAgreed, noon, log)
		_, err := s.Suggest(ctx, ada, "")
		if ae, ok := apperr.As(err); !ok || ae.Code != "suggestions_failed" {
			t.Fatalf("err = %v", err)
		}
		if repo.used != 0 || repo.refunds != 1 || len(model.asks) != 2 {
			t.Errorf("used %d refunds %d asks %d", repo.used, repo.refunds, len(model.asks))
		}
	})

	t.Run("waits for both to agree, and costs nothing", func(t *testing.T) {
		no := func(context.Context, uuid.UUID) (bool, error) { return false, nil }
		broken := func(context.Context, uuid.UUID) (bool, error) { return true, errors.New("down") }
		for name, p := range map[string]ai.Permission{"no": no, "can't tell": broken, "nobody to ask": nil} {
			repo, model := &memRepo{}, &fakeModel{reply: goodReply}
			_, err := prayers.NewSuggestions(repo, fakeCouples{ctxFor(ada, ben)}, model, p, noon, log).Suggest(ctx, ada, "")
			if err == nil || len(model.asks) != 0 || repo.used != 0 {
				t.Errorf("%s: err %v, asks %d, used %d", name, err, len(model.asks), repo.used)
			}
			if name != "can't tell" && !errors.Is(err, ai.ErrNotAgreed) {
				t.Errorf("%s: %v", name, err)
			}
		}
	})

	t.Run("no model, no partner, bad request", func(t *testing.T) {
		repo := &memRepo{}
		none := prayers.NewSuggestions(repo, fakeCouples{ctxFor(ada, ben)}, nil, bothAgreed, noon, log)
		if _, err := none.Suggest(ctx, ada, ""); !errors.Is(err, prayers.ErrSuggestionsUnavailable) {
			t.Errorf("no model: %v", err)
		}
		alone := ctxFor(ada, ben)
		alone.Members = alone.Members[:1]
		s := prayers.NewSuggestions(repo, fakeCouples{alone}, &fakeModel{reply: goodReply}, bothAgreed, noon, log)
		if _, err := s.Suggest(ctx, ada, ""); !errors.Is(err, prayers.ErrWaitingForPartner) {
			t.Errorf("alone: %v", err)
		}
		s = prayers.NewSuggestions(repo, fakeCouples{ctxFor(ada, ben)}, &fakeModel{reply: goodReply}, bothAgreed, noon, log)
		if _, err := s.Suggest(ctx, ada, strings.Repeat("a", 201)); err == nil {
			t.Error("a 201-character request was accepted")
		}
		if repo.used != 0 {
			t.Errorf("none of those should cost anything, used %d", repo.used)
		}
	})
}

func routes(t *testing.T, s *prayers.Suggestions, user uuid.UUID) http.Handler {
	t.Helper()
	mux := http.NewServeMux()
	auth := func(next http.Handler) http.Handler {
		return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			next.ServeHTTP(w, r.WithContext(authctx.WithUserID(r.Context(), user)))
		})
	}
	prayers.NewHandler(nil).WithSuggestions(s).RegisterRoutes(httpx.NewRouter(mux, auth, metrics.New()))
	return mux
}

func TestSuggestions_Route(t *testing.T) {
	ada, ben := uuid.New(), uuid.New()
	repo := &memRepo{}
	s := prayers.NewSuggestions(repo, fakeCouples{ctxFor(ada, ben)}, &fakeModel{reply: goodReply}, bothAgreed, noon, slog.New(slog.DiscardHandler))
	mux := routes(t, s, ada)

	post := func(body string) (int, map[string]any, http.Header) {
		w := httptest.NewRecorder()
		mux.ServeHTTP(w, httptest.NewRequest("POST", "/prayers/suggestions", strings.NewReader(body)))
		var out map[string]any
		if err := json.Unmarshal(w.Body.Bytes(), &out); err != nil {
			t.Fatalf("bad json %q", w.Body.String())
		}
		return w.Code, out, w.Header()
	}

	// An empty body and an empty object both mean "just suggest".
	for _, body := range []string{"", `{}`, `{"request":"about our finances"}`} {
		status, out, _ := post(body)
		points := out["data"].(map[string]any)["points"].([]any)
		if status != 200 || len(points) != 3 {
			t.Fatalf("%q = %d %v", body, status, out)
		}
		first := points[0].(map[string]any)
		if first["title"] != "Peace before Thursday" || first["text"] != "Lord, steady us." || first["scripture"] != "Philippians 4:6-7" {
			t.Errorf("shape = %v", first)
		}
	}

	if status, out, _ := post(`{"request":"` + strings.Repeat("a", 201) + `"}`); status != 400 {
		t.Errorf("too long = %d %v", status, out)
	}

	repo.used = prayers.SuggestionsPerDay
	status, out, h := post(`{}`)
	msg := out["error"].(map[string]any)["message"]
	if status != 429 || msg != "That’s all the suggestions for today. Try again tomorrow." || h.Get("Retry-After") != "43200" {
		t.Errorf("limit = %d %v retry-after %q", status, out, h.Get("Retry-After"))
	}
}

// With the real repository: what the brief is made of, and the day's count.
func TestSuggestions_Postgres(t *testing.T) {
	db := dbtest.New(t)
	ctx := context.Background()
	coupleID, ada, ben := pair(t, db)
	repo := prayers.NewPostgresRepository(db)
	now := time.Date(2026, 12, 18, 12, 0, 0, 0, time.UTC) // a Friday
	today := prayers.StartOfDay(now, time.UTC)
	week := prayers.StartOfWeek(now, time.UTC)

	save := func(start time.Time, titles ...string) uuid.UUID {
		id, err := repo.EnsureWeek(ctx, coupleID, start, ada, now)
		if err != nil {
			t.Fatal(err)
		}
		pts := make([]prayers.Point, len(titles))
		for i, title := range titles {
			pts[i] = prayers.Point{Position: i, Title: title, Weekdays: prayers.AllWeekdays}
		}
		if err := repo.ReplacePoints(ctx, id, pts, now); err != nil {
			t.Fatal(err)
		}
		return id
	}
	save(week, "Peace for the move", "Rest")
	save(week.AddDate(0, 0, -7), "Work worries")
	save(week.AddDate(0, 0, -7*6), "Too long ago")
	old := save(week.AddDate(0, 0, -14), "Healing for Mum")
	rec, err := repo.WeekByID(ctx, coupleID, old)
	if err != nil {
		t.Fatal(err)
	}
	if err := repo.SetAnswered(ctx, rec.Points[0].ID, ben, true, "private note about Ada", now); err != nil {
		t.Fatal(err)
	}

	if err := repo.KeepRequest(ctx, coupleID, ada, today, "Pray for my interview", now); err != nil {
		t.Fatal(err)
	}
	if err := repo.KeepRequest(ctx, coupleID, ben, today.AddDate(0, 0, -3), "Pray for the deadline", now); err != nil {
		t.Fatal(err)
	}
	if err := repo.KeepRequest(ctx, coupleID, ben, today.AddDate(0, 0, -30), "Ancient request", now); err != nil {
		t.Fatal(err)
	}

	exec := func(sql string, args ...any) {
		t.Helper()
		if _, err := db.Q(ctx).Exec(ctx, sql, args...); err != nil {
			t.Fatalf("%s: %v", sql, err)
		}
	}
	ev := func(title string, days int, kind string, creator uuid.UUID, done bool) {
		exec(`INSERT INTO events (id, couple_id, title, date, kind, created_by, done, created_at, updated_at)
		      VALUES ($1, $2, $3, $4, $5, $6, $7, now(), now())`, uuid.New(), coupleID, title, today.AddDate(0, 0, days), kind, creator, done)
	}
	ev("Dinner with parents", 3, "together", ben, false)
	ev("Later than two weeks", 20, "together", ben, false)
	ev("Already over", 2, "together", ben, true)
	ev("Ben's surprise", 4, "mine", ben, false)
	ev("My dentist", 5, "mine", ada, false)
	exec(`INSERT INTO goals (id, couple_id, title, target, unit, start_date, end_date, done, created_at, updated_at)
	      VALUES ($1, $2, 'Save for the trip', 100, 'count', $3, $3, false, now(), now())`, uuid.New(), coupleID, today)
	exec(`INSERT INTO goals (id, couple_id, title, target, unit, start_date, end_date, done, created_at, updated_at)
	      VALUES ($1, $2, 'Finished goal', 100, 'count', $3, $3, true, now(), now())`, uuid.New(), coupleID, today)
	exec(`INSERT INTO challenges (id, couple_id, template, title, started_on, created_at, updated_at)
	      VALUES ($1, $2, 'custom', 'Advent together', $3, now(), now())`, uuid.New(), coupleID, today)

	facts, err := repo.SuggestionFacts(ctx, coupleID, ada, today, week, now)
	if err != nil {
		t.Fatal(err)
	}
	eq := func(name string, got, want []string) {
		t.Helper()
		if strings.Join(got, "|") != strings.Join(want, "|") {
			t.Errorf("%s = %v, want %v", name, got, want)
		}
	}
	eq("this week", facts.ThisWeek, []string{"Peace for the move", "Rest"})
	eq("recent weeks", facts.RecentWeeks, []string{"Work worries", "Healing for Mum"})
	eq("answered", facts.Answered, []string{"Healing for Mum"})
	eq("goals", facts.Goals, []string{"Save for the trip"})
	eq("challenges", facts.Challenges, []string{"Advent together"})
	if len(facts.Requests) != 2 || !facts.Requests[0].Mine || facts.Requests[1].Mine || facts.Requests[1].Text != "Pray for the deadline" {
		t.Errorf("requests = %+v", facts.Requests)
	}
	if len(facts.Events) != 2 || facts.Events[0] != (prayers.BriefEvent{Title: "Dinner with parents", InDays: 3}) ||
		facts.Events[1].Title != "My dentist" {
		t.Errorf("events = %+v", facts.Events)
	}

	// What the model is sent has no names, emails or notes.
	brief := prayers.SuggestionBriefText(prayers.SuggestionBrief{
		Today: today, Season: prayers.Season(today), ThisWeek: facts.ThisWeek, RecentWeeks: facts.RecentWeeks,
		Answered: facts.Answered, Requests: facts.Requests, Events: facts.Events, Goals: facts.Goals, Challenges: facts.Challenges,
	})
	for _, never := range []string{"Ada", "Ben", "@example.com", "private note", ada.String(), ben.String(), coupleID.String()} {
		if strings.Contains(brief, never) {
			t.Errorf("brief contains %q:\n%s", never, brief)
		}
	}

	// The day's allowance: counted in the database, per day, given back on request.
	for i := 0; i < 3; i++ {
		if ok, err := repo.SpendSuggestion(ctx, coupleID, today, 3); err != nil || !ok {
			t.Fatalf("spend %d: %v %v", i, ok, err)
		}
	}
	if ok, _ := repo.SpendSuggestion(ctx, coupleID, today, 3); ok {
		t.Error("a fourth was allowed")
	}
	if ok, _ := repo.SpendSuggestion(ctx, coupleID, today.AddDate(0, 0, 1), 3); !ok {
		t.Error("tomorrow should start fresh")
	}
	if err := repo.RefundSuggestion(ctx, coupleID, today); err != nil {
		t.Fatal(err)
	}
	if ok, _ := repo.SpendSuggestion(ctx, coupleID, today, 3); !ok {
		t.Error("a refunded one should be spendable again")
	}
}

// bothAgreed is two people who have said yes to their words being sent.
func bothAgreed(context.Context, uuid.UUID) (bool, error) { return true, nil }
