package notifications

import (
	"context"
	"crypto/subtle"
	"encoding/json"
	"fmt"
	"log/slog"
	"net/http"
	"strings"
	"time"

	"github.com/falola13/amorae/apps/api/internal/platform/httpx"
)

// tickTimeout bounds one pass — a free scheduler retries a slow request
// after five minutes, and a hung tick would otherwise hold a DB connection
// for as long as the process lives.
const tickTimeout = 60 * time.Second

// tickAnswerWithin is how long the scheduler is kept waiting for the outcome.
// It hangs up at 30 seconds, as this server's own write timeout does, counts
// that as a failure, and switches the job off after 25 in a row. So a slow
// pass is answered for first, and finishes on its own.
const tickAnswerWithin = 20 * time.Second

// TickHandler runs one worker pass per request, since free hosting has no
// place for a long-lived process. Safe to expose: every send is claimed
// first (notification_sends), so the secret guards against cost, not
// correctness.
type TickHandler struct {
	worker *Worker
	secret string
	log    *slog.Logger
	// answerWithin is tickAnswerWithin, shorter in tests.
	answerWithin time.Duration
}

// tickOutcome is what one pass came to.
type tickOutcome struct {
	sent   int
	ran    bool
	reason string
	err    error
}

// NewTickHandler returns nil (no endpoint registered) when no secret is
// configured — off unless asked for, not on unless forbidden.
func NewTickHandler(w *Worker, secret string, log *slog.Logger) *TickHandler {
	if strings.TrimSpace(secret) == "" {
		return nil
	}
	return &TickHandler{worker: w, secret: secret, log: log, answerWithin: tickAnswerWithin}
}

func (h *TickHandler) RegisterRoutes(r *httpx.Router) {
	// Infrastructure route like /healthz: not under /v1, no envelope.
	r.Handle("POST /internal/tick", http.HandlerFunc(h.tick))
}

func (h *TickHandler) tick(w http.ResponseWriter, r *http.Request) {
	if !h.authorised(r) {
		// Bare 404: an unauthenticated caller learns nothing about this endpoint.
		http.NotFound(w, r)
		return
	}

	// Claim rows make an overlapping pass harmless, but two passes competing
	// for the same connections could turn one slow tick into several — and
	// Poke may already be running one of its own, so this goes through the
	// same lock rather than a second one of its own.
	//
	// And most ticks have nothing to do: the worker says when something could
	// next be due, and until then answering costs no database time at all —
	// which is what lets a serverless Postgres go to sleep between them.
	//
	// Off the request's own context: the scheduler hanging up must not stop a
	// pass halfway.
	done := make(chan tickOutcome, 1)
	go func() {
		ctx, cancel := context.WithTimeout(context.WithoutCancel(r.Context()), tickTimeout)
		defer cancel()
		o := h.pass(ctx)
		// Logged here, since a slow pass has nobody left to tell.
		if o.err != nil {
			h.log.Error("tick failed", "error", o.err)
		} else if o.sent > 0 {
			h.log.Info("notifications sent", "count", o.sent)
		}
		done <- o
	}()

	var o tickOutcome
	select {
	case o = <-done:
	case <-time.After(h.answerWithin):
		writeTick(w, http.StatusOK, map[string]any{"status": "still running"})
		return
	}
	if !o.ran {
		if o.reason == reasonRunning {
			writeTick(w, http.StatusOK, map[string]any{"status": "already running"})
			return
		}
		writeTick(w, http.StatusOK, map[string]any{
			"status": "nothing due",
			"next":   h.worker.NextDue().UTC().Format(time.RFC3339),
		})
		return
	}
	if o.err != nil {
		// 500 so the scheduler's log shows a failure, not a quiet zero-sent run.
		writeTick(w, http.StatusInternalServerError, map[string]any{"status": "failed", "sent": o.sent})
		return
	}
	writeTick(w, http.StatusOK, map[string]any{"status": "ok", "sent": o.sent})
}

// pass runs one, turning a panic into a failure: it is outside the request, so
// outside the middleware that would have caught it.
func (h *TickHandler) pass(ctx context.Context) (o tickOutcome) {
	defer func() {
		if p := recover(); p != nil {
			o = tickOutcome{ran: true, err: fmt.Errorf("panic: %v", p)}
		}
	}()
	o.sent, o.ran, o.reason, o.err = h.worker.TickIfDue(ctx)
	return o
}

// authorised accepts the secret as a bearer token, compared in constant time
// so the answer does not leak a character at a time.
func (h *TickHandler) authorised(r *http.Request) bool {
	given := strings.TrimSpace(strings.TrimPrefix(r.Header.Get("Authorization"), "Bearer "))
	return subtle.ConstantTimeCompare([]byte(given), []byte(h.secret)) == 1
}

func writeTick(w http.ResponseWriter, status int, body map[string]any) {
	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(status)
	_ = json.NewEncoder(w).Encode(body)
}
