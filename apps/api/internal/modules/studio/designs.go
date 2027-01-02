package studio

import (
	"fmt"
	"slices"
	"strings"
	"time"

	"github.com/google/uuid"
)

// Design is a look saved to use again. There is no field here that could hold
// a word, a photograph or a date, which is the whole of its privacy.
type Design struct {
	Kind     string    `json:"kind"`
	Theme    Theme     `json:"theme"`
	Patterns []Pattern `json:"patterns"`
}

type Pattern struct {
	Layout     string      `json:"layout"`
	Appearance *Appearance `json:"appearance,omitempty"`
	Advance    string      `json:"advance"`
	DwellMS    *int        `json:"dwell_ms,omitempty"`
	Slots      []Slot      `json:"slots"`
}

// Slot is an empty place for a block.
type Slot struct {
	Kind       string      `json:"kind"`
	Version    int         `json:"version"`
	Variant    string      `json:"variant"`
	Appearance *Appearance `json:"appearance,omitempty"`
}

type SavedDesign struct {
	ID        uuid.UUID
	Name      string
	Revision  int64
	Design    Design
	UpdatedAt time.Time
}

func (r *Registry) parseDesignName(name string) (string, error) {
	name = strings.TrimSpace(name)
	if name == "" {
		return "", invalidDocument("name", "Give the design a name.")
	}
	if runes(name) > r.Limits.DesignName {
		return "", tooLong("name", r.Limits.DesignName)
	}
	return name, nil
}

func (r *Registry) ParseDesign(raw []byte) (Design, error) {
	if len(raw) > r.Limits.DocumentBytes {
		return Design{}, ErrDocumentTooLarge
	}
	var d Design
	if err := strict(raw, &d); err != nil {
		return Design{}, invalidDocument("design", "That design couldn’t be read.")
	}
	if err := r.checkTheme(&d.Theme); err != nil {
		return Design{}, err
	}
	if d.Patterns == nil {
		d.Patterns = []Pattern{}
	}
	fits := map[string]bool{
		"style": len(d.Patterns) == 0, "scene": len(d.Patterns) == 1, "starter": len(d.Patterns) >= 1,
	}
	if !fits[d.Kind] {
		return Design{}, invalidDocument("kind", "Choose what to save.")
	}
	slots := 0
	for i := range d.Patterns {
		p := &d.Patterns[i]
		if err := r.checkArrangement(p.Layout, p.Advance, p.DwellMS); err != nil {
			return Design{}, err
		}
		if err := r.checkAppearance(p.Appearance, "patterns.appearance"); err != nil {
			return Design{}, err
		}
		if p.Slots == nil {
			p.Slots = []Slot{}
		}
		for _, s := range p.Slots {
			entry, ok := r.block(s.Kind, s.Version)
			if !ok || !slices.Contains(entry.Variants, s.Variant) {
				return Design{}, invalidDocument("patterns.slots", "That design uses something Studio doesn’t know.")
			}
			if err := r.checkAppearance(s.Appearance, "patterns.slots.appearance"); err != nil {
				return Design{}, err
			}
		}
		slots += len(p.Slots)
	}
	if slots > r.Limits.DesignSlots || len(d.Patterns) > r.Limits.DesignSlots {
		return Design{}, invalidDocument("patterns", fmt.Sprintf("A saved design holds up to %d places.", r.Limits.DesignSlots))
	}
	return d, nil
}
