package ai

import (
	"crypto/sha256"
	"sync"
	"time"
)

// Small on purpose: it is there for the same thing asked twice, not to keep
// anybody's words. Nothing in it is written down, and a restart empties it.
const (
	cacheMost    = 200
	cacheLargest = 256 << 10
)

type cache struct {
	now func() time.Time
	mu  sync.Mutex
	all map[[sha256.Size]byte]kept
}

type kept struct {
	res   Result
	until time.Time
}

func newCache(now func() time.Time) *cache {
	return &cache{now: now, all: map[[sha256.Size]byte]kept{}}
}

func (c *cache) get(key [sha256.Size]byte) (Result, bool) {
	c.mu.Lock()
	defer c.mu.Unlock()
	k, ok := c.all[key]
	if !ok || !c.now().Before(k.until) {
		delete(c.all, key)
		return Result{}, false
	}
	return k.res, true
}

func (c *cache) put(key [sha256.Size]byte, res Result, d time.Duration) {
	if len(res.Text) > cacheLargest || (res.File != nil && len(res.File.Data) > cacheLargest) {
		return
	}
	c.mu.Lock()
	defer c.mu.Unlock()
	now := c.now()
	if len(c.all) >= cacheMost {
		soonest, found := key, false
		for k, v := range c.all {
			if !now.Before(v.until) {
				delete(c.all, k)
			} else if !found || v.until.Before(c.all[soonest].until) {
				soonest, found = k, true
			}
		}
		if len(c.all) >= cacheMost {
			delete(c.all, soonest)
		}
	}
	c.all[key] = kept{res, now.Add(d)}
}
