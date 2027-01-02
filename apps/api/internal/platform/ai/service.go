package ai

import (
	"context"
	"crypto/sha256"
	"encoding/json"
	"errors"
	"fmt"
	"log/slog"
	"math/rand/v2"
	"net/http"
	"slices"
	"strings"
	"time"
	"unicode/utf8"

	"github.com/falola13/amorae/apps/api/internal/platform/ratelimit"
)

const (
	// How long one provider is given, unless the caller has less time left.
	textTimeout = 20 * time.Second
	fileTimeout = 45 * time.Second
	// A provider that is down is asked this many times before the next one.
	tries     = 2
	firstWait = 300 * time.Millisecond
)

// Credential is what turns a provider on, from the environment.
type Credential struct {
	Key string
	// Account is Cloudflare's account ID.
	Account string
	// BaseURL is where Ollama is.
	BaseURL string
	// Model replaces the registry's text model.
	Model string
}

// Observer counts what happened: never who asked, or what.
type Observer interface {
	AIRequest(provider, capability, outcome string, seconds float64)
	AIUsage(provider string, tokensIn, tokensOut int, units float64)
	AIReady(provider string, ready bool)
}

type Options struct {
	Registry    Registry
	Credentials map[string]Credential
	// Only, when it names any, is exactly which providers may be used. Empty
	// is every one with a key that the registry turns on by default.
	Only     []string
	Ledger   Ledger
	Observer Observer
	Log      *slog.Logger
	Now      func() time.Time
	// Client is for tests. Nil is a plain one.
	Client *http.Client
}

// Service picks who answers. Build it with New; a nil *Service can do nothing
// and says so.
type Service struct {
	routes    map[Capability][]string
	providers map[string]*link
	ledger    Ledger
	observer  Observer
	log       *slog.Logger
	now       func() time.Time
	wait      func(context.Context, time.Duration) error
	cache     *cache
}

// link is one provider that is switched on.
type link struct {
	name   string
	entry  Entry
	api    Provider
	minute *ratelimit.Limiter
	health *breaker
}

func New(o Options) *Service {
	client := o.Client
	if client == nil {
		client = &http.Client{}
	}
	// A key must never follow a redirect to somewhere else.
	c := *client
	c.CheckRedirect = func(*http.Request, []*http.Request) error { return http.ErrUseLastResponse }

	s := &Service{
		routes: o.Registry.Routes, providers: map[string]*link{}, ledger: o.Ledger, observer: o.Observer,
		log: o.Log, now: o.Now, wait: sleep, cache: newCache(o.Now),
	}
	for name, e := range o.Registry.Providers {
		cred := o.Credentials[name]
		if cred.Key == "" && cred.BaseURL == "" {
			continue
		}
		switch {
		case !e.Free:
			o.Log.Warn("an AI provider has a key but no free plan that can be used, so it stays off", "provider", name)
			continue
		case len(o.Only) > 0 && !slices.Contains(o.Only, name), len(o.Only) == 0 && !e.OnByDefault:
			o.Log.Info("an AI provider has a key but is not switched on", "provider", name)
			continue
		}
		base := strings.ReplaceAll(e.BaseURL, "{account}", cred.Account)
		if base == "" {
			base = strings.TrimRight(cred.BaseURL, "/") + "/v1"
		}
		if cred.Model != "" {
			e.Models = withModel(e.Models, cred.Model)
		}
		l := &link{name: name, entry: e, health: &breaker{}}
		switch e.Kind {
		case "openai":
			l.api = &openAI{base: base, key: cred.Key, client: &c}
		case "openrouter":
			l.api = openRouter(base, cred.Key, &c)
		case "cloudflare":
			l.api = newCloudflare(base, cred.Key, &c)
		case "gemini":
			l.api = &gemini{base: base, key: cred.Key, client: &c}
		default:
			o.Log.Error("the AI registry has a provider of a kind this build doesn't know", "provider", name)
			continue
		}
		if e.Limits.MinuteRequests > 0 {
			l.minute = ratelimit.New(e.Limits.MinuteRequests, time.Minute, o.Now)
		}
		s.providers[name] = l
		s.observer.AIReady(name, true)
		o.Log.Info("AI provider ready", "provider", name, "private_content", !e.Learns)
	}
	return s
}

// withModel puts a configured model in place of the one that writes text.
func withModel(models []Model, id string) []Model {
	out := slices.Clone(models)
	for i := range out {
		if slices.Contains(out[i].Does, Chat) || slices.Contains(out[i].Does, Creative) {
			out[i].ID = id
		}
	}
	return out
}

// Can reports whether anything is set up to do this. It says nothing about
// whether it is working, or has any of today left.
func (s *Service) Can(c Capability, private Sensitivity) bool {
	return s != nil && len(s.able(Request{Capability: c, Sensitivity: private})) > 0
}

type candidate struct {
	*link
	model Model
}

// able is who may answer, best first. This is where private words are kept
// from a provider that learns.
func (s *Service) able(req Request) []candidate {
	var out []candidate
	for _, name := range s.routes[req.Capability] {
		l, on := s.providers[name]
		if !on || (l.entry.Learns && req.Sensitivity != Generic) {
			continue
		}
		m, ok := l.entry.model(req.Capability)
		if !ok || (m.MaxText > 0 && utf8.RuneCountInString(req.Text) > m.MaxText) {
			continue
		}
		out = append(out, candidate{l, m})
	}
	return out
}

// Do asks each provider in turn until one answers.
func (s *Service) Do(ctx context.Context, req Request) (Result, error) {
	return s.run(ctx, req, nil)
}

// Stream is Do with the words handed over as they come. Once any have been,
// nobody else is asked: a second answer can't follow half of the first.
func (s *Service) Stream(ctx context.Context, req Request, emit func(string) error) (Result, error) {
	return s.run(ctx, req, emit)
}

func (s *Service) run(ctx context.Context, req Request, emit func(string) error) (Result, error) {
	if s == nil {
		return Result{}, ErrUnavailable
	}
	if req.CacheFor > 0 && req.Sensitivity != Generic && req.CacheScope == "" {
		return Result{}, errors.New("ai: a private answer can't be cached without saying whose it is")
	}
	key := cacheKey(req)
	if req.CacheFor > 0 {
		if res, ok := s.cache.get(key); ok {
			res.Cached = true
			if emit != nil {
				return res, emit(res.Text)
			}
			return res, nil
		}
	}

	who := s.able(req)
	for i, c := range who {
		res, sent, err := s.ask(ctx, c, req, emit, i == len(who)-1)
		if err == nil {
			if req.CacheFor > 0 {
				s.cache.put(key, res, req.CacheFor)
			}
			return res, nil
		}
		if ctx.Err() != nil {
			return Result{}, because(ErrUnavailable, ctx.Err())
		}
		var e *Error
		if errors.As(err, &e) && e.Fault == Refused {
			return Result{}, because(ErrRefused, err)
		}
		if sent {
			return Result{}, because(ErrUnavailable, err)
		}
	}
	return Result{}, ErrUnavailable
}

// ask is one provider's turn. sent is whether any words have already been
// handed over.
func (s *Service) ask(ctx context.Context, c candidate, req Request, emit func(string) error, last bool) (res Result, sent bool, err error) {
	pass := func(text string) error {
		sent = true
		return emit(text)
	}
	for try := range tries {
		if !c.health.ready(s.now()) {
			return Result{}, sent, &Error{Fault: Down}
		}
		if c.minute != nil {
			if ok, _ := c.minute.Allow(c.name); !ok {
				return Result{}, sent, &Error{Fault: Busy}
			}
		}
		day := s.now().UTC().Truncate(24 * time.Hour)
		reserved := c.model.Units.estimate(req)
		ok, lerr := s.ledger.Reserve(ctx, c.name, day, reserved, c.entry.Limits)
		if lerr != nil {
			// Uncounted is unlimited, so without the count nothing is sent.
			s.log.Error("counting AI use failed, so nothing was sent", "provider", c.name, "error", lerr)
			return Result{}, sent, lerr
		}
		if !ok {
			s.observer.AIRequest(c.name, string(req.Capability), "limit", 0)
			return Result{}, sent, &Error{Fault: Spent}
		}

		start := s.now()
		res, err = s.attempt(ctx, c, req, emit, pass, last)
		s.settle(ctx, c, day, reserved, req, &res, err)
		outcome := "ok"
		if err != nil {
			outcome = faultOf(err).Fault.String()
			if errors.Is(err, context.Canceled) {
				outcome = "cancelled"
			}
		}
		s.observer.AIRequest(c.name, string(req.Capability), outcome, s.now().Sub(start).Seconds())
		if err == nil {
			s.observer.AIUsage(c.name, res.Usage.TokensIn, res.Usage.TokensOut, res.Usage.Units)
			c.health.worked()
			s.observer.AIReady(c.name, true)
			res.Provider, res.Model = c.name, c.model.ID
			return res, sent, nil
		}
		// They left, or what they were sent couldn't be delivered: not the
		// provider's doing.
		if ctx.Err() == context.Canceled || errors.Is(err, errEmit) {
			return Result{}, sent, err
		}
		fault := faultOf(err)
		s.log.Warn("an AI provider didn't answer", "provider", c.name, "model", c.model.ID,
			"capability", string(req.Capability), "fault", fault.Fault.String(), "status", fault.Status)
		if c.health.failed(s.now(), fault) {
			s.observer.AIReady(c.name, false)
		}
		if fault.Fault != Down || sent || try == tries-1 {
			return Result{}, sent, err
		}
		// Backing off, with some chance in it so that many don't return at once.
		pause := firstWait << try
		if werr := s.wait(ctx, pause/2+rand.N(pause)); werr != nil {
			return Result{}, sent, err
		}
	}
	return Result{}, sent, err
}

var errEmit = errors.New("ai: the words could not be handed over")

func (s *Service) attempt(ctx context.Context, c candidate, req Request, emit, pass func(string) error, last bool) (Result, error) {
	limit := textTimeout
	if req.Capability == DrawImage || req.Capability == Speak || req.Capability == Transcribe {
		limit = fileTimeout
	}
	// With somebody else to fall back on, a slow one doesn't get all the time.
	if end, ok := ctx.Deadline(); ok && !last {
		limit = min(limit, time.Until(end)*6/10)
	}
	ctx, cancel := context.WithTimeout(ctx, limit)
	defer cancel()
	if emit == nil {
		return c.api.Do(ctx, c.model, req)
	}
	handOver := func(text string) error {
		if err := pass(text); err != nil {
			return errors.Join(errEmit, err)
		}
		return nil
	}
	if st, ok := c.api.(Streamer); ok {
		return st.Stream(ctx, c.model, req, handOver)
	}
	res, err := c.api.Do(ctx, c.model, req)
	if err != nil {
		return res, err
	}
	return res, handOver(res.Text)
}

// settle puts right what was set aside. One that timed out may have been done
// in full, so it keeps its whole reservation.
func (s *Service) settle(ctx context.Context, c candidate, day time.Time, reserved float64, req Request, res *Result, err error) {
	switch {
	case err == nil:
		res.Usage.Units = c.model.Units.actual(req, res.Usage)
	case faultOf(err).Fault == Slow, faultOf(err).Fault == Unfit && faultOf(err).Status == http.StatusOK, errors.Is(err, context.Canceled), errors.Is(err, errEmit):
		res.Usage.Units = reserved
	default:
		res.Usage = Usage{}
	}
	// Whoever asked may have gone; the count still has to be right.
	ctx, cancel := context.WithTimeout(context.WithoutCancel(ctx), 5*time.Second)
	defer cancel()
	if err := s.ledger.Settle(ctx, c.name, day, reserved, res.Usage); err != nil {
		s.log.Warn("AI use was left at its estimate", "provider", c.name, "error", err)
	}
}

// because keeps the cause for the log while the message stays the person's.
func because(public, cause error) error {
	return fmt.Errorf("%w: %w", public, cause)
}

func sleep(ctx context.Context, d time.Duration) error {
	t := time.NewTimer(d)
	defer t.Stop()
	select {
	case <-ctx.Done():
		return ctx.Err()
	case <-t.C:
		return nil
	}
}

func cacheKey(req Request) [sha256.Size]byte {
	req.CacheFor = 0
	// Everything in it is plain data, so this can't fail.
	raw, _ := json.Marshal(req)
	return sha256.Sum256(raw)
}

// Writer is a Service that only writes JSON, for one purpose: the small
// interface the app's modules ask for.
type Writer struct {
	service    *Service
	capability Capability
	private    Sensitivity
}

// Writer is nil when nothing is set up to do it.
func (s *Service) Writer(c Capability, private Sensitivity) *Writer {
	if !s.Can(c, private) {
		return nil
	}
	return &Writer{service: s, capability: c, private: private}
}

// JSON returns what the model replied, having been told it must be a JSON
// object. Whether it is one, and whether it says anything worth believing, is
// the caller's to check.
func (w *Writer) JSON(ctx context.Context, messages []Message, temperature float64) (string, error) {
	res, err := w.service.Do(ctx, Request{
		Capability: w.capability, Sensitivity: w.private, Messages: messages, JSON: true, Temperature: temperature,
	})
	return res.Text, err
}

// Artist is a Service that only draws.
type Artist struct{ service *Service }

// Artist is nil when nothing is set up to draw from private words.
func (s *Service) Artist() *Artist {
	if !s.Can(DrawImage, Private) {
		return nil
	}
	return &Artist{service: s}
}

func (a *Artist) Draw(ctx context.Context, prompt string) (Blob, error) {
	res, err := a.service.Do(ctx, Request{Capability: DrawImage, Text: prompt})
	if err != nil {
		return Blob{}, err
	}
	return *res.File, nil
}

// SentTo is everywhere private words could go for these, by name, so that
// people can be told before they agree.
func (s *Service) SentTo(of ...Capability) []string {
	if s == nil {
		return nil
	}
	var out []string
	for _, c := range of {
		for _, w := range s.able(Request{Capability: c}) {
			if !slices.Contains(out, w.entry.Title) {
				out = append(out, w.entry.Title)
			}
		}
	}
	slices.Sort(out)
	return out
}
