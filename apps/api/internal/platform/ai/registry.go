package ai

import (
	"bytes"
	_ "embed"
	"encoding/json"
	"fmt"
	"math"
	"slices"
	"strings"
	"unicode/utf8"
)

// The providers, their models, limits and prices in units: the one place any
// of them is named. AI_REGISTRY_FILE replaces it without a new build, since
// providers retire models more often than this app is released.
//
//go:embed registry.json
var builtIn []byte

type Registry struct {
	// Checked is when this was last read against the providers' own pages.
	Checked   string                  `json:"checked"`
	Routes    map[Capability][]string `json:"routes"`
	Providers map[string]Entry        `json:"providers"`
}

type Entry struct {
	// Title is the name people know it by, for the notice they agree to.
	Title   string `json:"title"`
	Kind    string `json:"kind"`
	BaseURL string `json:"base_url"`
	// Free is whether its API can be used at no cost. One that can't is never
	// called, whatever else is configured.
	Free bool `json:"free"`
	// Learns is whether what is sent may be used to train, or read by people.
	Learns bool `json:"learns"`
	// OnByDefault is whether a key alone turns it on.
	OnByDefault bool    `json:"on_by_default"`
	Limits      Limits  `json:"limits"`
	Models      []Model `json:"models"`
}

// Limits are this app's own, set below the provider's. Zero is no limit.
type Limits struct {
	MinuteRequests int     `json:"minute_requests"`
	DayRequests    int     `json:"day_requests"`
	DayUnits       float64 `json:"day_units"`
	MonthRequests  int     `json:"month_requests"`
}

type Model struct {
	ID    string       `json:"id"`
	Does  []Capability `json:"does"`
	Units Price        `json:"units"`
	Voice string       `json:"voice"`
	// MaxText is the most characters it draws or speaks from.
	MaxText int `json:"max_text"`
}

// Price is what a request takes from a daily allowance counted in units.
type Price struct {
	PerRequest float64 `json:"per_request"`
	Per1kIn    float64 `json:"per_1k_in"`
	Per1kOut   float64 `json:"per_1k_out"`
	Per1kChars float64 `json:"per_1k_chars"`
	PerMinute  float64 `json:"per_minute"`
}

// BuiltIn is the registry this build came with.
func BuiltIn() (Registry, error) { return ParseRegistry(builtIn) }

func ParseRegistry(raw []byte) (Registry, error) {
	var r Registry
	dec := json.NewDecoder(bytes.NewReader(raw))
	dec.DisallowUnknownFields()
	if err := dec.Decode(&r); err != nil {
		return Registry{}, fmt.Errorf("reading the AI registry: %w", err)
	}
	for c, names := range r.Routes {
		for _, n := range names {
			if _, ok := r.Providers[n]; !ok {
				return Registry{}, fmt.Errorf("AI registry: %s is routed to %q, which isn't there", c, n)
			}
		}
	}
	for name, e := range r.Providers {
		if e.Kind != "openrouter" {
			continue
		}
		for _, m := range e.Models {
			if !strings.HasSuffix(m.ID, ":free") {
				return Registry{}, fmt.Errorf("AI registry: %s model %q is not a :free one", name, m.ID)
			}
		}
	}
	return r, nil
}

func (e Entry) model(c Capability) (Model, bool) {
	for _, m := range e.Models {
		if m.ID != "" && slices.Contains(m.Does, c) {
			return m, true
		}
	}
	return Model{}, false
}

// estimate is what a request could take at most, set aside before it is sent.
// Four characters a token is usual; three leaves room.
func (p Price) estimate(req Request) float64 {
	chars := utf8.RuneCountInString(req.Text)
	tokens := 0
	for _, m := range req.Messages {
		tokens += utf8.RuneCountInString(m.Content)/3 + 8
		if m.Image != nil {
			tokens += 2000
		}
	}
	for _, t := range req.Texts {
		tokens += utf8.RuneCountInString(t)/3 + 1
	}
	return p.PerRequest + p.Per1kIn*float64(tokens)/1000 + p.Per1kOut*float64(maxTokens(req))/1000 +
		p.Per1kChars*float64(chars)/1000 + p.PerMinute*math.Max(1, math.Ceil(req.Seconds/60))
}

// actual is what it took, from the tokens the provider counted. Everything
// else costs what was estimated.
func (p Price) actual(req Request, u Usage) float64 {
	if u.TokensIn == 0 && u.TokensOut == 0 {
		return p.estimate(req)
	}
	return p.PerRequest + p.Per1kIn*float64(u.TokensIn)/1000 + p.Per1kOut*float64(u.TokensOut)/1000
}

func maxTokens(req Request) int {
	if req.MaxTokens > 0 {
		return req.MaxTokens
	}
	return outputGuess
}
