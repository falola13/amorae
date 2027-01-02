package ai

import (
	"sync"
	"time"
)

const (
	// Failures in a row before a provider is left alone for a while.
	openAfter = 3
	restFor   = time.Minute
	restMost  = 15 * time.Minute
	// A bad key won't put itself right, but it may be corrected.
	deniedFor = 10 * time.Minute
)

// breaker leaves a provider alone after it fails, so that people aren't kept
// waiting on something known to be broken.
type breaker struct {
	mu     sync.Mutex
	misses int
	until  time.Time
}

func (b *breaker) ready(now time.Time) bool {
	b.mu.Lock()
	defer b.mu.Unlock()
	return !now.Before(b.until)
}

func (b *breaker) worked() {
	b.mu.Lock()
	defer b.mu.Unlock()
	b.misses, b.until = 0, time.Time{}
}

// failed records it, and reports whether the provider is now being rested.
func (b *breaker) failed(now time.Time, e *Error) bool {
	b.mu.Lock()
	defer b.mu.Unlock()
	rest := time.Duration(0)
	switch e.Fault {
	case Down, Slow:
		b.misses++
		if over := b.misses - openAfter; over >= 0 {
			rest = min(restFor<<min(over, 4), restMost)
		}
	case Busy:
		rest = restFor
		if e.RetryAfter > 0 {
			rest = min(e.RetryAfter, 24*time.Hour)
		}
	case Spent:
		// Until the allowance starts again.
		rest = now.UTC().Truncate(24 * time.Hour).Add(24 * time.Hour).Sub(now)
	case Denied:
		rest = deniedFor
	// What was asked was the trouble, not who.
	case Unfit, Refused:
	}
	if rest == 0 {
		return false
	}
	b.until = now.Add(rest)
	return true
}
