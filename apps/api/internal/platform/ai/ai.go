// Package ai is the one way Amorae talks to a model. A caller says what it
// needs (to write, to draw, to listen) and how private the words are. Which
// provider answers, and what happens when one is down or used up, is decided
// here and nowhere else.
//
// Two rules hold for every request. It never costs money: only providers and
// models the registry marks free are used, inside limits kept below theirs.
// And words marked Private never reach a provider that learns from them.
package ai

import (
	"context"
	"errors"
	"fmt"
	"time"

	"github.com/falola13/amorae/apps/api/internal/platform/apperr"
)

// Capability is what is being asked for.
type Capability string

const (
	Creative    Capability = "creative"
	Chat        Capability = "chat"
	Reasoning   Capability = "reasoning"
	Structured  Capability = "structured"
	DrawImage   Capability = "draw_image"
	SeeImage    Capability = "see_image"
	Transcribe  Capability = "transcribe"
	Speak       Capability = "speak"
	Embed       Capability = "embed"
	maxReply               = 16 << 20
	outputGuess            = 4096
)

// Sensitivity is how private the content is. The zero value is the careful
// one, so a caller that forgets to say is treated as private.
type Sensitivity int

const (
	// Private is anything either of them wrote, or about them.
	Private Sensitivity = iota
	// Generic is the app's own words, with nothing of anybody's in it.
	Generic
)

// Blob is a file held in memory.
type Blob struct {
	MIME string
	Data []byte
}

// Message is one turn: "system", "user" or "assistant".
type Message struct {
	Role    string
	Content string
	// Only for SeeImage.
	Image *Blob
}

// Request is one thing asked. Which fields matter follows from Capability.
type Request struct {
	Capability  Capability
	Sensitivity Sensitivity

	Messages    []Message
	JSON        bool
	Temperature float64
	// Zero is a sensible default.
	MaxTokens int

	// DrawImage and Speak work from Text, Embed from Texts, Transcribe from Audio.
	Text  string
	Texts []string
	Voice string
	Audio *Blob
	// Seconds is how long Audio lasts, as far as the caller knows.
	Seconds float64

	// CacheFor keeps the answer in memory and gives it again to the same
	// question. CacheScope says whose it is, so one couple is never answered
	// with another's; it is required for anything Private.
	CacheFor   time.Duration
	CacheScope string
}

// Usage is what one answer took. Units are the provider's own (Cloudflare's
// neurons), or zero where only requests are counted.
type Usage struct {
	TokensIn, TokensOut int
	Units               float64
}

// Result is the answer, in the field the capability fills.
type Result struct {
	Text    string
	File    *Blob
	Vectors [][]float32

	Provider, Model string
	Usage           Usage
	Cached          bool
}

// Provider is one service that can answer. Implementations make one attempt
// and classify what went wrong; they never retry.
type Provider interface {
	Do(ctx context.Context, model Model, req Request) (Result, error)
}

// Streamer is a Provider that can also answer a word at a time.
type Streamer interface {
	Stream(ctx context.Context, model Model, req Request, emit func(string) error) (Result, error)
}

var (
	ErrUnavailable = apperr.Conflict("ai_unavailable", "This isn’t available right now. You can carry on without it.")
	ErrRefused     = apperr.Conflict("ai_refused", "That one couldn’t be made. Try putting it another way.")
)

// Fault is why a provider didn't answer, which decides what happens next.
type Fault int

const (
	// Down is a server error or no connection: worth one more go.
	Down Fault = iota
	// Slow is a timeout. It may have been done, so it isn't asked again.
	Slow
	// Busy is a rate limit that clears by itself soon.
	Busy
	// Spent is the free allowance used up, or a request for payment.
	Spent
	// Denied is a bad key.
	Denied
	// Unfit is a request or model this provider won't take, or a reply that
	// can't be read. Another provider may do better.
	Unfit
	// Refused is the model declining. Nobody else is asked to say it instead.
	Refused
)

var faultNames = [...]string{"down", "slow", "busy", "spent", "denied", "unfit", "refused"}

func (f Fault) String() string { return faultNames[f] }

// Error is a provider's failure. It holds a status and never a body, which
// can repeat the prompt.
type Error struct {
	Fault      Fault
	Status     int
	RetryAfter time.Duration
}

func (e *Error) Error() string { return fmt.Sprintf("%s (status %d)", e.Fault, e.Status) }

func faultOf(err error) *Error {
	var e *Error
	switch {
	case errors.As(err, &e):
		return e
	case errors.Is(err, context.DeadlineExceeded):
		return &Error{Fault: Slow}
	}
	return &Error{Fault: Down}
}
