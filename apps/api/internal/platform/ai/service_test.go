package ai

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"log/slog"
	"net/http"
	"net/http/httptest"
	"strings"
	"sync"
	"testing"
	"time"

	"github.com/falola13/amorae/apps/api/internal/platform/apperr"
)

type memoryLedger struct {
	mu       sync.Mutex
	requests map[string]int
	units    map[string]float64
	err      error
}

func (l *memoryLedger) Reserve(_ context.Context, p string, day time.Time, units float64, lim Limits) (bool, error) {
	l.mu.Lock()
	defer l.mu.Unlock()
	k := p + day.Format(time.DateOnly)
	if l.err != nil || (lim.DayRequests > 0 && l.requests[k] >= lim.DayRequests) || (lim.DayUnits > 0 && l.units[k]+units > lim.DayUnits) {
		return false, l.err
	}
	l.requests[k]++
	l.units[k] += units
	return true, nil
}

func (l *memoryLedger) Settle(_ context.Context, p string, day time.Time, reserved float64, u Usage) error {
	l.mu.Lock()
	defer l.mu.Unlock()
	l.units[p+day.Format(time.DateOnly)] += u.Units - reserved
	return nil
}

type silent struct{}

func (silent) AIRequest(string, string, string, float64) {}
func (silent) AIUsage(string, int, int, float64)         {}
func (silent) AIReady(string, bool)                      {}

// world is every provider, each a handler on a local server. Nothing here can
// reach a real one.
type world struct {
	t       *testing.T
	s       *Service
	ledger  *memoryLedger
	log     bytes.Buffer
	now     time.Time
	mu      sync.Mutex
	calls   []string
	bodies  []string
	answers map[string]func(w http.ResponseWriter, r *http.Request)
}

func chatOK(text string) func(http.ResponseWriter, *http.Request) {
	return func(w http.ResponseWriter, _ *http.Request) {
		_, _ = fmt.Fprintf(w, `{"choices":[{"message":{"content":%q},"finish_reason":"stop"}],"usage":{"prompt_tokens":10,"completion_tokens":5}}`, text)
	}
}

func geminiOK(text string) func(http.ResponseWriter, *http.Request) {
	return func(w http.ResponseWriter, _ *http.Request) {
		_, _ = fmt.Fprintf(w, `{"candidates":[{"content":{"parts":[{"text":%q}]},"finishReason":"STOP"}],"usageMetadata":{"promptTokenCount":10,"totalTokenCount":15}}`, text)
	}
}

func fails(code int) func(http.ResponseWriter, *http.Request) {
	return func(w http.ResponseWriter, _ *http.Request) {
		w.WriteHeader(code)
		_, _ = w.Write([]byte(`{"error":"the secret garden"}`))
	}
}

func newWorld(t *testing.T, keys string, change func(*Registry, *Options)) *world {
	t.Helper()
	x := &world{t: t, now: time.Date(2027, 1, 1, 12, 0, 0, 0, time.UTC), answers: map[string]func(http.ResponseWriter, *http.Request){},
		ledger: &memoryLedger{requests: map[string]int{}, units: map[string]float64{}}}
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		name := strings.Split(r.URL.Path, "/")[1]
		body, _ := io.ReadAll(r.Body)
		x.mu.Lock()
		x.calls = append(x.calls, name)
		x.bodies = append(x.bodies, string(body))
		x.mu.Unlock()
		r.Body = io.NopCloser(bytes.NewReader(body))
		x.answers[name](w, r)
	}))
	t.Cleanup(srv.Close)
	reg, err := BuiltIn()
	if err != nil {
		t.Fatal(err)
	}
	for name, e := range reg.Providers {
		e.BaseURL = srv.URL + "/" + name
		reg.Providers[name] = e
		x.answers[name] = fails(500)
	}
	o := Options{Registry: reg, Credentials: map[string]Credential{}, Ledger: x.ledger, Observer: silent{},
		Log: slog.New(slog.NewTextHandler(&x.log, nil)), Now: func() time.Time { return x.now }}
	for _, k := range strings.Fields(keys) {
		o.Credentials[k] = Credential{Key: "key-of-" + k, Account: "acct"}
		o.Only = append(o.Only, k)
	}
	if change != nil {
		change(&reg, &o)
	}
	x.s = New(o)
	x.s.wait = func(context.Context, time.Duration) error { return nil }
	return x
}

func (x *world) called() string { return strings.Join(x.calls, " ") }

func say(c Capability, private Sensitivity) Request {
	return Request{Capability: c, Sensitivity: private, Messages: []Message{{Role: "system", Content: "be kind"}, {Role: "user", Content: "the secret garden"}}}
}

func TestRegistry(t *testing.T) {
	r, err := BuiltIn()
	if err != nil {
		t.Fatal(err)
	}
	for c, names := range r.Routes {
		for _, n := range names {
			if n == "ollama" {
				continue // Its model comes from the environment.
			}
			if _, ok := r.Providers[n].model(c); !ok {
				t.Errorf("%s is routed to %s, which has no model for it", c, n)
			}
		}
	}
	for name, e := range r.Providers {
		if name != "ollama" && e.Free && e.Limits == (Limits{}) {
			t.Errorf("%s has no limit", name)
		}
	}
	for _, bad := range []string{
		`{"routes":{"chat":["nobody"]}}`,
		`{"providers":{"openrouter":{"kind":"openrouter","models":[{"id":"some/paid-model"}]}}}`,
		`{"provders":{}}`,
	} {
		if _, err := ParseRegistry([]byte(bad)); err == nil {
			t.Errorf("%s was accepted", bad)
		}
	}
}

// The rule everything else rests on: what people write is never given to a
// provider that learns from it, even when it is the only one left.
func TestPrivateWordsNeverReachAProviderThatLearns(t *testing.T) {
	x := newWorld(t, "gemini groq", nil)
	x.answers["gemini"] = geminiOK("hello")
	if _, err := x.s.Do(context.Background(), say(Creative, Private)); !errors.Is(err, ErrUnavailable) {
		t.Errorf("err = %v", err)
	}
	if strings.Contains(x.called(), "gemini") {
		t.Fatalf("called %s", x.called())
	}
	if res, err := x.s.Do(context.Background(), say(Creative, Generic)); err != nil || res.Provider != "gemini" || res.Text != "hello" {
		t.Errorf("generic: %+v %v", res, err)
	}
	only := newWorld(t, "gemini", nil)
	if only.s.Can(Creative, Private) || !only.s.Can(Creative, Generic) || only.s.Writer(Creative, Private) != nil {
		t.Error("gemini alone should only do generic work")
	}
	// A request that doesn't say is a private one.
	if _, err := only.s.Do(context.Background(), Request{Capability: Creative}); err == nil || only.called() != "" {
		t.Errorf("unmarked: %v, called %q", err, only.called())
	}
}

func TestNothingThatCostsIsUsed(t *testing.T) {
	x := newWorld(t, "mistral openrouter", nil)
	x.answers["mistral"] = chatOK("paid")
	x.answers["openrouter"] = fails(402)
	if _, err := x.s.Do(context.Background(), say(Creative, Generic)); !errors.Is(err, ErrUnavailable) {
		t.Errorf("err = %v", err)
	}
	if x.called() != "openrouter" {
		t.Errorf("called %q", x.called())
	}
	// Asked for payment, it isn't asked again that day, and is the next.
	_, _ = x.s.Do(context.Background(), say(Creative, Generic))
	if x.called() != "openrouter" {
		t.Errorf("asked again: %q", x.called())
	}
	x.now = x.now.Add(12 * time.Hour)
	_, _ = x.s.Do(context.Background(), say(Creative, Generic))
	if x.called() != "openrouter openrouter" {
		t.Errorf("next day: %q", x.called())
	}
	var sent struct {
		Model    string
		Models   []string
		Provider struct {
			DataCollection string             `json:"data_collection"`
			ZDR            bool               `json:"zdr"`
			AllowFallbacks *bool              `json:"allow_fallbacks"`
			MaxPrice       map[string]float64 `json:"max_price"`
		}
	}
	if err := json.Unmarshal([]byte(x.bodies[0]), &sent); err != nil {
		t.Fatal(err)
	}
	p := sent.Provider
	if !strings.HasSuffix(sent.Model, ":free") || sent.Models != nil || p.DataCollection != "deny" || !p.ZDR ||
		p.AllowFallbacks == nil || *p.AllowFallbacks || len(p.MaxPrice) != 2 || p.MaxPrice["prompt"] != 0 || p.MaxPrice["completion"] != 0 {
		t.Errorf("sent %s", x.bodies[0])
	}

	// A paid model set by hand is refused before it is sent.
	y := newWorld(t, "openrouter", func(_ *Registry, o *Options) {
		o.Credentials["openrouter"] = Credential{Key: "k", Model: "some/paid-model"}
	})
	if _, err := y.s.Do(context.Background(), say(Creative, Private)); err == nil || y.called() != "" {
		t.Errorf("paid model: %v, called %q", err, y.called())
	}
}

func TestProvidersAreSwitchedOnOneByOne(t *testing.T) {
	all := func(only ...string) *Service {
		return newWorld(t, "groq cloudflare gemini openrouter", func(_ *Registry, o *Options) { o.Only = only }).s
	}
	names := func(s *Service) int { return len(s.providers) }
	if s := all(); names(s) != 3 || s.providers["gemini"] != nil {
		t.Errorf("by default: %d", names(s))
	}
	if s := all("groq"); names(s) != 1 || s.providers["groq"] == nil {
		t.Errorf("only groq: %d", names(s))
	}
	if s := all("none"); names(s) != 0 || s.Can(Chat, Generic) {
		t.Errorf("none: %d", names(s))
	}
	var off *Service
	if _, err := off.Do(context.Background(), say(Chat, Generic)); !errors.Is(err, ErrUnavailable) || off.Can(Chat, Generic) {
		t.Errorf("nil service: %v", err)
	}
}

func TestFallback(t *testing.T) {
	ctx := context.Background()
	for name, c := range map[string]struct {
		groq   func(http.ResponseWriter, *http.Request)
		called string
		err    error
	}{
		"down is tried twice, then the next": {fails(503), "groq groq cloudflare", nil},
		"busy goes straight to the next":     {fails(429), "groq cloudflare", nil},
		"a bad key":                          {fails(401), "groq cloudflare", nil},
		"a model that is gone":               {fails(404), "groq cloudflare", nil},
		"nonsense":                           {func(w http.ResponseWriter, _ *http.Request) { _, _ = w.Write([]byte("<html>")) }, "groq cloudflare", nil},
		"cut short": {func(w http.ResponseWriter, _ *http.Request) {
			_, _ = w.Write([]byte(`{"choices":[{"message":{"content":"Dear"},"finish_reason":"length"}]}`))
		}, "groq cloudflare", nil},
		"a refusal is the answer": {func(w http.ResponseWriter, _ *http.Request) {
			_, _ = w.Write([]byte(`{"choices":[{"message":{"content":""},"finish_reason":"content_filter"}]}`))
		}, "groq", ErrRefused},
	} {
		x := newWorld(t, "groq cloudflare", nil)
		x.answers["groq"] = c.groq
		x.answers["cloudflare"] = chatOK("hello")
		res, err := x.s.Do(ctx, say(Chat, Private))
		if x.called() != c.called || !errors.Is(err, c.err) || (c.err == nil && res.Provider != "cloudflare") {
			t.Errorf("%s: called %q, %v", name, x.called(), err)
		}
		if c.err != nil {
			if _, ok := apperr.As(err); !ok {
				t.Errorf("%s: not one to show: %v", name, err)
			}
		}
		if s := x.log.String(); strings.Contains(s, "secret") || strings.Contains(s, "key-of") {
			t.Errorf("%s logged %s", name, s)
		}
	}
}

func TestBreaker(t *testing.T) {
	x := newWorld(t, "groq", nil)
	ask := func() { _, _ = x.s.Do(context.Background(), say(Chat, Private)) }
	ask() // Two tries.
	ask() // The third opens it, so there is no fourth.
	ask()
	if len(x.calls) != 3 {
		t.Fatalf("%d calls", len(x.calls))
	}
	x.now = x.now.Add(61 * time.Second)
	x.answers["groq"] = chatOK("back")
	if res, err := x.s.Do(context.Background(), say(Chat, Private)); err != nil || res.Text != "back" {
		t.Errorf("after the rest: %v", err)
	}
	// Told how long to wait, it waits that long.
	x.answers["groq"] = func(w http.ResponseWriter, _ *http.Request) {
		w.Header().Set("Retry-After", "600")
		w.WriteHeader(429)
	}
	ask()
	n := len(x.calls)
	x.now = x.now.Add(9 * time.Minute)
	ask()
	if len(x.calls) != n {
		t.Error("asked before it said to")
	}
	x.now = x.now.Add(2 * time.Minute)
	ask()
	if len(x.calls) != n+1 {
		t.Error("not asked after the wait")
	}
}

func TestLimits(t *testing.T) {
	ctx := context.Background()
	t.Run("a day's requests", func(t *testing.T) {
		x := newWorld(t, "groq", func(r *Registry, _ *Options) {
			e := r.Providers["groq"]
			e.Limits = Limits{DayRequests: 2}
			r.Providers["groq"] = e
		})
		x.answers["groq"] = chatOK("hi")
		for i, want := range []bool{true, true, false} {
			if _, err := x.s.Do(ctx, say(Chat, Private)); (err == nil) != want {
				t.Errorf("request %d: %v", i, err)
			}
		}
		if len(x.calls) != 2 {
			t.Errorf("%d sent", len(x.calls))
		}
	})
	t.Run("a minute's", func(t *testing.T) {
		x := newWorld(t, "groq", nil)
		x.answers["groq"] = chatOK("hi")
		for range 12 {
			_, _ = x.s.Do(ctx, say(Chat, Private))
		}
		if len(x.calls) != 10 {
			t.Errorf("%d sent", len(x.calls))
		}
	})
	t.Run("units are held before and put right after", func(t *testing.T) {
		x := newWorld(t, "cloudflare", nil)
		x.answers["cloudflare"] = chatOK("hi")
		res, err := x.s.Do(ctx, say(Chat, Private))
		want := (10*9.1 + 5*27.3) / 1000
		if got := x.ledger.units["cloudflare2027-01-01"]; err != nil || got < want-1e-9 || got > want+1e-9 || res.Usage.Units != want {
			t.Errorf("units %v, want %v, %v", got, want, err)
		}
		x.ledger.units["cloudflare2027-01-01"] = 8990
		if _, err := x.s.Do(ctx, say(Chat, Private)); err == nil || len(x.calls) != 1 {
			t.Errorf("past the limit: %v", err)
		}
	})
	t.Run("Cloudflare says it is used up", func(t *testing.T) {
		x := newWorld(t, "cloudflare", nil)
		x.answers["cloudflare"] = func(w http.ResponseWriter, _ *http.Request) {
			w.WriteHeader(429)
			_, _ = w.Write([]byte(`{"success":false,"errors":[{"code":3036}]}`))
		}
		_, _ = x.s.Do(ctx, say(Chat, Private))
		x.now = x.now.Add(11 * time.Hour)
		_, _ = x.s.Do(ctx, say(Chat, Private))
		if len(x.calls) != 1 {
			t.Errorf("%d sent", len(x.calls))
		}
	})
	t.Run("no count, no request", func(t *testing.T) {
		x := newWorld(t, "groq", nil)
		x.ledger.err = errors.New("database down")
		if _, err := x.s.Do(ctx, say(Chat, Private)); !errors.Is(err, ErrUnavailable) || len(x.calls) != 0 {
			t.Errorf("%v, %d sent", err, len(x.calls))
		}
	})
}

func TestASlowOneLeavesTimeForTheNext(t *testing.T) {
	x := newWorld(t, "groq cloudflare", nil)
	x.answers["groq"] = func(_ http.ResponseWriter, r *http.Request) { <-r.Context().Done() }
	x.answers["cloudflare"] = chatOK("hi")
	ctx, cancel := context.WithTimeout(context.Background(), time.Second)
	defer cancel()
	if res, err := x.s.Do(ctx, say(Chat, Private)); err != nil || res.Provider != "cloudflare" || len(x.calls) != 2 {
		t.Errorf("%+v %v, called %q", res, err, x.called())
	}
}

func TestLeavingIsNotTheProvidersFault(t *testing.T) {
	x := newWorld(t, "groq cloudflare", nil)
	ctx, cancel := context.WithCancel(context.Background())
	x.answers["groq"] = func(_ http.ResponseWriter, r *http.Request) { cancel(); <-r.Context().Done() }
	_, err := x.s.Do(ctx, say(Chat, Private))
	if !errors.Is(err, context.Canceled) || x.called() != "groq" || x.s.providers["groq"].health.misses != 0 {
		t.Errorf("%v, called %q", err, x.called())
	}
}

func TestCache(t *testing.T) {
	ctx := context.Background()
	x := newWorld(t, "groq", nil)
	x.answers["groq"] = chatOK("hi")
	req := say(Chat, Private)
	req.CacheFor = time.Hour
	if _, err := x.s.Do(ctx, req); err == nil || len(x.calls) != 0 {
		t.Error("a private answer was kept without saying whose it is")
	}
	for _, c := range []struct {
		scope  string
		cached bool
	}{{"one", false}, {"one", true}, {"two", false}} {
		req.CacheScope = c.scope
		if res, err := x.s.Do(ctx, req); err != nil || res.Cached != c.cached {
			t.Errorf("%+v: %+v %v", c, res, err)
		}
	}
	x.now = x.now.Add(time.Hour)
	if res, _ := x.s.Do(ctx, req); res.Cached {
		t.Error("kept too long")
	}
	for i := range cacheMost + 50 {
		x.s.cache.put([32]byte{byte(i), byte(i >> 8), 1}, Result{}, time.Hour)
	}
	if n := len(x.s.cache.all); n > cacheMost {
		t.Errorf("%d kept", n)
	}
}

func TestStream(t *testing.T) {
	ctx := context.Background()
	events := func(lines ...string) func(http.ResponseWriter, *http.Request) {
		return func(w http.ResponseWriter, _ *http.Request) {
			for _, l := range lines {
				_, _ = fmt.Fprintf(w, "data: %s\n\n", l)
			}
		}
	}
	a, b := `{"choices":[{"delta":{"content":"Dear "}}]}`, `{"choices":[{"delta":{"content":"you"},"finish_reason":"stop"}]}`
	run := func(x *world) (string, Result, error) {
		var got strings.Builder
		res, err := x.s.Stream(ctx, say(Chat, Generic), func(s string) error { got.WriteString(s); return nil })
		return got.String(), res, err
	}

	x := newWorld(t, "groq cloudflare", nil)
	x.answers["groq"] = events(a, b, `{"choices":[],"usage":{"prompt_tokens":3,"completion_tokens":2}}`, "[DONE]")
	if got, res, err := run(x); err != nil || got != "Dear you" || res.Text != got || res.Usage.TokensOut != 2 {
		t.Errorf("%q %+v %v", got, res, err)
	}

	// Broken off half way, nobody else starts again from the top.
	x = newWorld(t, "groq cloudflare", nil)
	x.answers["groq"] = events(a)
	x.answers["cloudflare"] = events(a, b)
	if got, _, err := run(x); err == nil || got != "Dear " || x.called() != "groq" {
		t.Errorf("broken: %q %v, called %q", got, err, x.called())
	}

	// Failing before a word, the next one is asked.
	x = newWorld(t, "groq cloudflare", nil)
	x.answers["groq"] = fails(429)
	x.answers["cloudflare"] = events(a, b)
	if got, _, err := run(x); err != nil || got != "Dear you" {
		t.Errorf("fallback: %q %v", got, err)
	}

	x = newWorld(t, "gemini", nil)
	x.answers["gemini"] = events(`{"candidates":[{"content":{"parts":[{"text":"Dear "}]}}]}`, `{"candidates":[{"content":{"parts":[{"text":"you"}]},"finishReason":"STOP"}]}`)
	if got, _, err := run(x); err != nil || got != "Dear you" {
		t.Errorf("gemini: %q %v", got, err)
	}
}
