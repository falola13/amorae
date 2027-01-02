// Package metrics wraps a private prometheus.Registry, never the global
// default, so tests can spin up an isolated registry without collisions.
package metrics

import (
	"net/http"

	"github.com/prometheus/client_golang/prometheus"
	"github.com/prometheus/client_golang/prometheus/promhttp"
)

// Metrics holds the HTTP-layer counters and histograms every route records
// into. Deliberately small: one counter and one histogram cover "what's
// slow" and "what's erroring".
type Metrics struct {
	registry        *prometheus.Registry
	requestsTotal   *prometheus.CounterVec
	requestDuration *prometheus.HistogramVec

	// Product counts (Q-14): how many, never who or what.
	signups        prometheus.Counter
	couplesCreated prometheus.Counter
	couplesPaired  prometheus.Counter
	couplesEnded   prometheus.Counter

	studioPublished     prometheus.Counter
	studioCleanupErrors prometheus.Counter

	aiRequests *prometheus.CounterVec
	aiDuration *prometheus.HistogramVec
	aiUsage    *prometheus.CounterVec
	aiReady    *prometheus.GaugeVec
}

func New() *Metrics {
	registry := prometheus.NewRegistry()

	requestsTotal := prometheus.NewCounterVec(prometheus.CounterOpts{
		Name: "http_requests_total",
		Help: "Total HTTP requests handled, labelled by method, route and status.",
	}, []string{"method", "route", "status"})

	requestDuration := prometheus.NewHistogramVec(prometheus.HistogramOpts{
		Name:    "http_request_duration_seconds",
		Help:    "HTTP request duration in seconds, labelled by method, route and status.",
		Buckets: prometheus.DefBuckets,
	}, []string{"method", "route", "status"})

	signups := prometheus.NewCounter(prometheus.CounterOpts{
		Name: "amorae_signups_total",
		Help: "Accounts created.",
	})
	couplesCreated := prometheus.NewCounter(prometheus.CounterOpts{
		Name: "amorae_couples_created_total",
		Help: "Couples created (first member only).",
	})
	couplesPaired := prometheus.NewCounter(prometheus.CounterOpts{
		Name: "amorae_couples_paired_total",
		Help: "Couples completed by a second member joining.",
	})
	couplesEnded := prometheus.NewCounter(prometheus.CounterOpts{
		Name: "amorae_couples_ended_total",
		Help: "Couples ended by a partner leaving.",
	})

	studioPublished := prometheus.NewCounter(prometheus.CounterOpts{
		Name: "amorae_studio_publish_total",
		Help: "Studio experiences scheduled or updated.",
	})
	studioCleanupErrors := prometheus.NewCounter(prometheus.CounterOpts{
		Name: "amorae_studio_asset_cleanup_errors_total",
		Help: "Studio photos the image provider would not delete.",
	})

	aiRequests := prometheus.NewCounterVec(prometheus.CounterOpts{
		Name: "amorae_ai_requests_total",
		Help: "Requests to AI providers, by what was asked for and how it went.",
	}, []string{"provider", "capability", "outcome"})
	aiDuration := prometheus.NewHistogramVec(prometheus.HistogramOpts{
		Name:    "amorae_ai_request_duration_seconds",
		Help:    "How long AI providers took.",
		Buckets: []float64{0.5, 1, 2, 4, 8, 15, 30, 45},
	}, []string{"provider", "capability"})
	aiUsage := prometheus.NewCounterVec(prometheus.CounterOpts{
		Name: "amorae_ai_usage_total",
		Help: "Tokens in and out, and the provider's own units where it has them.",
	}, []string{"provider", "unit"})
	aiReady := prometheus.NewGaugeVec(prometheus.GaugeOpts{
		Name: "amorae_ai_provider_ready",
		Help: "1 when the provider last answered, 0 while it is being left alone after failing.",
	}, []string{"provider"})

	registry.MustRegister(aiRequests, aiDuration, aiUsage, aiReady)
	registry.MustRegister(studioPublished, studioCleanupErrors)
	registry.MustRegister(requestsTotal, requestDuration, signups, couplesCreated, couplesPaired, couplesEnded)

	return &Metrics{
		registry:        registry,
		requestsTotal:   requestsTotal,
		requestDuration: requestDuration,
		signups:         signups,
		couplesCreated:  couplesCreated,
		couplesPaired:   couplesPaired,
		couplesEnded:    couplesEnded,

		studioPublished:     studioPublished,
		studioCleanupErrors: studioCleanupErrors,

		aiRequests: aiRequests,
		aiDuration: aiDuration,
		aiUsage:    aiUsage,
		aiReady:    aiReady,
	}
}

func (m *Metrics) SignedUp()      { m.signups.Inc() }
func (m *Metrics) CoupleCreated() { m.couplesCreated.Inc() }
func (m *Metrics) CouplePaired()  { m.couplesPaired.Inc() }
func (m *Metrics) CoupleEnded()   { m.couplesEnded.Inc() }

func (m *Metrics) StudioPublished()     { m.studioPublished.Inc() }
func (m *Metrics) StudioCleanupFailed() { m.studioCleanupErrors.Inc() }

// AIRequest records one request to a provider. One that was never sent, being
// over a limit, has no duration.
func (m *Metrics) AIRequest(provider, capability, outcome string, seconds float64) {
	m.aiRequests.WithLabelValues(provider, capability, outcome).Inc()
	if outcome != "limit" {
		m.aiDuration.WithLabelValues(provider, capability).Observe(seconds)
	}
}

func (m *Metrics) AIUsage(provider string, tokensIn, tokensOut int, units float64) {
	m.aiUsage.WithLabelValues(provider, "tokens_in").Add(float64(tokensIn))
	m.aiUsage.WithLabelValues(provider, "tokens_out").Add(float64(tokensOut))
	m.aiUsage.WithLabelValues(provider, "units").Add(units)
}

func (m *Metrics) AIReady(provider string, ready bool) {
	v := 0.0
	if ready {
		v = 1
	}
	m.aiReady.WithLabelValues(provider).Set(v)
}

// Observe records one completed request. route is the registration pattern
// (e.g. "GET /v1/users/me"), not the raw path, to keep label cardinality bounded.
func (m *Metrics) Observe(method, route, status string, seconds float64) {
	m.requestsTotal.WithLabelValues(method, route, status).Inc()
	m.requestDuration.WithLabelValues(method, route, status).Observe(seconds)
}

// Handler serves this Metrics' own registry, not promhttp's global default.
func (m *Metrics) Handler() http.Handler {
	return promhttp.HandlerFor(m.registry, promhttp.HandlerOpts{})
}
