package challenges_test

import (
	"context"
	"encoding/json"
	"log/slog"
	"math/rand/v2"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"

	"github.com/google/uuid"

	"github.com/falola13/amorae/apps/api/internal/modules/challenges"
	"github.com/falola13/amorae/apps/api/internal/platform/authctx"
	"github.com/falola13/amorae/apps/api/internal/platform/database/dbtest"
	"github.com/falola13/amorae/apps/api/internal/platform/httpx"
	"github.com/falola13/amorae/apps/api/internal/platform/metrics"
)

// The idea routes and the shapes the web is built against.
func TestIdeas_Routes(t *testing.T) {
	db := dbtest.New(t)
	coupleID, a, b := pair(t, db, "UTC")
	clk := &clock{t: time.Date(2026, 12, 18, 11, 0, 0, 0, time.UTC)}
	repo := challenges.NewPostgresRepository(db)
	svc := challenges.NewService(repo, fixedCouple{coupleID}, clk.now, noPoke{})
	ideas := challenges.NewIdeas(repo, fixedCouple{coupleID}, &ideaModel{reply: togetherCount}, bothAgreed, clk.now, noPoke{},
		slog.New(slog.DiscardHandler), rand.New(rand.NewPCG(3, 4)))

	mux := http.NewServeMux()
	caller := a
	auth := func(next http.Handler) http.Handler {
		return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			next.ServeHTTP(w, r.WithContext(authctx.WithUserID(r.Context(), caller)))
		})
	}
	challenges.NewHandler(svc, fakePartners{a, b}).WithIdeas(ideas).RegisterRoutes(httpx.NewRouter(mux, auth, metrics.New()))

	call := func(who uuid.UUID, method, path, body string) (int, map[string]any) {
		t.Helper()
		caller = who
		w := httptest.NewRecorder()
		mux.ServeHTTP(w, httptest.NewRequest(method, path, strings.NewReader(body)))
		var out map[string]any
		if w.Body.Len() > 0 {
			if err := json.Unmarshal(w.Body.Bytes(), &out); err != nil {
				t.Fatalf("%s %s: bad json %q", method, path, w.Body.String())
			}
		}
		return w.Code, out
	}

	status, out := call(a, "GET", "/challenges/suggestions/current", "")
	if status != 200 || out["data"] != nil {
		t.Fatalf("no idea yet = %d %v", status, out)
	}

	status, out = call(a, "POST", "/challenges/suggestions", "")
	if status != 201 {
		t.Fatalf("ask = %d %v", status, out)
	}
	s := out["data"].(map[string]any)
	for _, key := range []string{"id", "title", "why", "category", "kind", "days", "measure", "unit",
		"daily_target", "prompts", "created_at", "expires_at", "tweaks_left"} {
		if _, ok := s[key]; !ok {
			t.Errorf("suggestion has no %q: %v", key, s)
		}
	}
	id := s["id"].(string)

	if status, out := call(b, "POST", "/challenges/suggestions/"+id+"/tweak", `{"request":""}`); status != 400 {
		t.Errorf("empty tweak = %d %v", status, out)
	}

	status, out = call(a, "POST", "/challenges/suggestions/"+id+"/accept", `{"days":4,"daily_target":6}`)
	if status != 201 {
		t.Fatalf("accept = %d %v", status, out)
	}
	c := out["data"].(map[string]any)
	if c["status"] != "proposed" || c["ai"] != true || c["measure"] != "count" || c["unit"] != "glasses" ||
		c["daily_target"] != float64(6) || c["category"] != "health" || c["created_by"] != a.String() || len(c["days"].([]any)) != 4 {
		t.Errorf("accepted = %v", c)
	}
	cid := c["id"].(string)

	if status, out := call(b, "POST", "/challenges/"+cid+"/respond", `{}`); status != 400 {
		t.Errorf("respond without an answer = %d %v", status, out)
	}
	status, out = call(b, "POST", "/challenges/"+cid+"/respond", `{"accept":true}`)
	if status != 200 || out["data"].(map[string]any)["status"] != "active" {
		t.Fatalf("respond = %d %v", status, out)
	}

	status, out = call(b, "PATCH", "/challenges/"+cid+"/days/1", `{"value":6}`)
	if status != 200 {
		t.Fatalf("mark a value = %d %v", status, out)
	}
	day := out["data"].(map[string]any)["days"].([]any)[0].(map[string]any)
	if day["value"] != float64(6) || day["done"] != true || day["partner_value"] != nil {
		t.Errorf("day = %v", day)
	}

	// Asking again after it was taken: the idea it was is gone.
	if status, out := call(a, "POST", "/challenges/suggestions/"+id+"/dismiss", ""); status != 404 {
		t.Errorf("dismiss a taken idea = %d %v", status, out)
	}
}

// bothAgreed is two people who have said yes to their words being sent.
func bothAgreed(context.Context, uuid.UUID) (bool, error) { return true, nil }
